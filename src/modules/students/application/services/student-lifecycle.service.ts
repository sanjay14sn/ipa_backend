import { Inject, Injectable, Logger } from "@nestjs/common";
import { ListQueryDto } from "@shared/pagination/pagination.dto";
import { TransactionService } from "@infra/database/transaction.service";
import { EventIdempotencyRepository } from "@shared/events/event-idempotency.repository";
import {
  StudentLifecycleDigestRow,
  StudentLifecycleExpiringSoonEvent,
  StudentLifecycleInvalidatedEvent,
} from "@shared/events/domain-events.classes";
import {
  FRANCHISE_READER,
  type FranchiseReader,
  type FranchiseView,
} from "@franchise-network/index-contracts";
import {
  StudentRepository,
  StudentLifecycleCandidate,
} from "../../infrastructure/repositories/student.repository";
import {
  StudentLifecycleInvalidationReason,
  StudentLifecycleStatus,
} from "../../domain/entities/student.entity";
import {
  StudentLifecycleExtensionInvalidError,
  StudentNotFoundError,
} from "../../students.errors";
import { StudentsEventEmitter } from "../../events/students.emitter";

const MISSED_CERTIFICATE_REASON: StudentLifecycleInvalidationReason =
  "CERTIFICATE_NOT_ISSUED_AFTER_LEVEL_DURATION_GRACE";
// Inactive grace allowed on top of the level's base duration before a missed
// certificate invalidates the student: one full month (deadline = duration + 1 month).
const GRACE_MONTHS = 1;

/**
 * Mirrors the scheduler's cron timezone. A local const rather than an import
 * from receivables: that would add a cross-module-internals edge for a string,
 * and `test/architecture.spec.ts` pins that count at a ceiling.
 */
const LIFECYCLE_TIME_ZONE = "Asia/Kolkata";

/** Advance-warning rungs, descending. A student fires at the smallest it enters. */
const REMINDER_THRESHOLD_DAYS = [30, 7] as const;
const MAX_REMINDER_DAYS = Math.max(...REMINDER_THRESHOLD_DAYS);

export interface StudentLifecycleRunResult {
  success: boolean;
  invalidatedCount: number;
  studentIds: number[];
  runAt: Date;
}

export interface StudentExpiryReminderRunResult {
  success: boolean;
  runAt: Date;
  /** Digest events emitted — one per (threshold, franchise). */
  digestsEmitted: number;
  /** Students freshly claimed and therefore included in a digest. */
  studentsNotified: number;
}

@Injectable()
export class StudentLifecycleService {
  private readonly logger = new Logger(StudentLifecycleService.name);

  constructor(
    private readonly students: StudentRepository,
    @Inject(FRANCHISE_READER)
    private readonly franchiseReads: FranchiseReader,
    private readonly emitter: StudentsEventEmitter,
    private readonly idempotency: EventIdempotencyRepository,
    private readonly transactions: TransactionService,
  ) {}

  async runDailyInvalidation(
    runDate = new Date(),
  ): Promise<StudentLifecycleRunResult> {
    const candidates =
      await this.students.findLifecycleInvalidationCandidates();
    const due = candidates.filter((candidate) =>
      this.isPastDeadline(candidate, runDate),
    );
    const studentIds = due.map((candidate) => candidate.student.id);

    await this.students.markLifecycleInvalidated(studentIds, {
      reason: MISSED_CERTIFICATE_REASON,
      managedBy: null,
    });

    this.logger.log(
      `Invalidated ${studentIds.length} students for missed certificate deadlines`,
    );

    // Post-commit and best-effort: `markLifecycleInvalidated` opens its own
    // internal transaction and exposes no seam to join, and a notification must
    // never fail or reverse an authoritative state change that already
    // committed. At-least-once-after-commit is the right guarantee here; the
    // idempotency claim inside closes the duplicate side.
    try {
      await this.emitInvalidationDigests(due, runDate);
    } catch (error) {
      this.logger.error(
        "Invalidation digest emission failed",
        error instanceof Error ? error.stack : String(error),
      );
    }

    return {
      success: true,
      invalidatedCount: studentIds.length,
      studentIds,
      runAt: new Date(),
    };
  }

  /**
   * Daily advance warning (T-30 / T-7) for students approaching their
   * certificate deadline, as ONE digest per franchisee per rung — a franchise
   * can hold dozens of students and dozens of emails is spam.
   *
   * Exactly-once per (student, threshold, deadline). The deadline is part of the
   * key on purpose: it is mutable via `lifecycleExtendedUntil`, so an extension
   * yields a new key and correctly re-arms the reminder against the NEW deadline
   * with no claim-invalidation logic.
   */
  async runExpiryReminderSweep(
    runDate = new Date(),
  ): Promise<StudentExpiryReminderRunResult> {
    const candidates =
      await this.students.findLifecycleInvalidationCandidates();

    const upcoming = candidates
      .map((candidate) => {
        const deadline = this.calculateDeadline(candidate);
        const daysRemaining = this.daysUntilDeadline(deadline, runDate);
        return { candidate, deadline, daysRemaining };
      })
      .filter(
        (row) => row.daysRemaining >= 0 && row.daysRemaining <= MAX_REMINDER_DAYS,
      );

    if (!upcoming.length) {
      return { success: true, runAt: runDate, digestsEmitted: 0, studentsNotified: 0 };
    }

    // Resolve franchises BEFORE claiming. Claiming a student whose franchisee
    // cannot be resolved would burn the key permanently and silence that
    // student's reminder forever.
    const franchises = await this.resolveFranchises(
      upcoming.map((row) => row.candidate),
    );

    const groups = new Map<
      string,
      { threshold: number; franchise: FranchiseView; rows: typeof upcoming }
    >();
    for (const row of upcoming) {
      const threshold = this.resolveThreshold(row.daysRemaining);
      if (threshold == null) continue;
      const franchiseId = String(row.candidate.student.franchiseId ?? "");
      const franchise = franchises.get(franchiseId);
      if (!franchise || !franchise.franchiseeId) {
        this.logger.warn(
          `Skipping student ${row.candidate.student.id}: no franchisee resolved for franchise ${franchiseId}`,
        );
        continue;
      }
      const key = `${threshold}:${franchiseId}`;
      const group = groups.get(key);
      if (group) group.rows.push(row);
      else groups.set(key, { threshold, franchise, rows: [row] });
    }

    const runDay = this.runDayLocal(runDate);
    let digestsEmitted = 0;
    let studentsNotified = 0;

    for (const group of groups.values()) {
      try {
        const claimed = await this.transactions.run(async (transaction) => {
          const fresh: StudentLifecycleDigestRow[] = [];
          // Claimed one key at a time on purpose. This is NOT the banned N+1 —
          // the read is a single batched findByIds above. A multi-key
          // bulkCreate({ignoreDuplicates}) returns rows only for inserted keys,
          // so it cannot tell you WHICH of N keys you won, and mis-attributing
          // claims is far worse than N inserts once a day.
          for (const row of group.rows) {
            const isNew = await this.idempotency.recordOnce(
              `student-expiring-soon:t${group.threshold}:${row.deadline}`,
              String(row.candidate.student.id),
              { transaction },
            );
            if (isNew) fresh.push(this.buildDigestRow(row));
          }
          if (!fresh.length) return null;
          await this.emitter.emitLifecycleExpiringSoon(
            new StudentLifecycleExpiringSoonEvent(
              group.franchise.id,
              group.franchise.franchiseeId,
              group.franchise.name,
              group.threshold,
              runDay,
              fresh,
            ),
            transaction,
          );
          return fresh;
        });
        if (claimed) {
          digestsEmitted += 1;
          studentsNotified += claimed.length;
        }
      } catch (error) {
        this.logger.error(
          `Expiry reminder digest failed for franchise ${group.franchise.id}: ${
            error instanceof Error ? error.message : String(error)
          }`,
        );
      }
    }

    this.logger.log(
      `Sent ${digestsEmitted} student expiry digest(s) covering ${studentsNotified} student(s)`,
    );
    return { success: true, runAt: runDate, digestsEmitted, studentsNotified };
  }

  /** One digest per franchisee listing the students just invalidated. */
  private async emitInvalidationDigests(
    due: StudentLifecycleCandidate[],
    runDate: Date,
  ): Promise<void> {
    if (!due.length) return;
    const runDay = this.runDayLocal(runDate);
    const franchises = await this.resolveFranchises(due);

    const byFranchise = new Map<
      string,
      { franchise: FranchiseView; rows: StudentLifecycleCandidate[] }
    >();
    for (const candidate of due) {
      const franchiseId = String(candidate.student.franchiseId ?? "");
      const franchise = franchises.get(franchiseId);
      if (!franchise || !franchise.franchiseeId) continue;
      const group = byFranchise.get(franchiseId);
      if (group) group.rows.push(candidate);
      else byFranchise.set(franchiseId, { franchise, rows: [candidate] });
    }

    for (const group of byFranchise.values()) {
      await this.transactions.run(async (transaction) => {
        const fresh: StudentLifecycleDigestRow[] = [];
        for (const candidate of group.rows) {
          const deadline = this.calculateDeadline(candidate);
          // Keyed by run day, not bare student id: `reactivateLifecycle` can
          // bring a student back, and a genuine re-invalidation months later
          // must produce a new digest. Same-day reruns (two pods both running
          // the bootstrap catch-up) collapse to one.
          const isNew = await this.idempotency.recordOnce(
            `student-lifecycle-invalidated:${runDay}`,
            String(candidate.student.id),
            { transaction },
          );
          if (isNew) {
            fresh.push(
              this.buildDigestRow({
                candidate,
                deadline,
                daysRemaining: this.daysUntilDeadline(deadline, runDate),
              }),
            );
          }
        }
        if (!fresh.length) return;
        await this.emitter.emitLifecycleInvalidated(
          new StudentLifecycleInvalidatedEvent(
            group.franchise.id,
            group.franchise.franchiseeId,
            group.franchise.name,
            MISSED_CERTIFICATE_REASON,
            runDay,
            fresh,
          ),
          transaction,
        );
      });
    }
  }

  /** One batched lookup for every distinct franchise in the candidate set. */
  private async resolveFranchises(
    candidates: StudentLifecycleCandidate[],
  ): Promise<Map<string, FranchiseView>> {
    const ids = [
      ...new Set(
        candidates
          .map((candidate) => candidate.student.franchiseId)
          .filter((id): id is string => typeof id === "string" && id.length > 0),
      ),
    ];
    if (!ids.length) return new Map();
    const franchises = await this.franchiseReads.findByIds(ids);
    return new Map(franchises.map((franchise) => [franchise.id, franchise]));
  }

  private buildDigestRow(row: {
    candidate: StudentLifecycleCandidate;
    deadline: string;
    daysRemaining: number;
  }): StudentLifecycleDigestRow {
    const student = row.candidate.student as any;
    return new StudentLifecycleDigestRow(
      student.id,
      String(student.name ?? ""),
      String(student.rollNo ?? ""),
      String(row.candidate.level?.name ?? ""),
      row.deadline,
      row.daysRemaining,
    );
  }

  /** The SMALLEST rung this student has entered; null when outside all of them. */
  private resolveThreshold(daysRemaining: number): number | null {
    if (daysRemaining < 0) return null;
    const entered = REMINDER_THRESHOLD_DAYS.filter(
      (threshold) => daysRemaining <= threshold,
    ).sort((a, b) => a - b);
    return entered[0] ?? null;
  }

  /**
   * The run's calendar day in the timezone the cron fires in. `en-CA` yields
   * YYYY-MM-DD.
   *
   * NOT `toISOString().slice(0,10)`: at 00:15 IST on a UTC-clocked server that
   * returns YESTERDAY, which is off-by-one on every day count below.
   */
  private runDayLocal(runDate: Date): string {
    return new Intl.DateTimeFormat("en-CA", {
      timeZone: LIFECYCLE_TIME_ZONE,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).format(runDate);
  }

  /**
   * Whole calendar days from the run day to the deadline; negative once past.
   *
   * Deliberately separate from `isDeadlineBeforeRunDate`, which compares a
   * UTC-parsed deadline against LOCAL midnight and survives only because it is a
   * `<` test. Four specs pin that method's month-boundary behaviour, so it is
   * left alone; a day *difference* needs the timezone-correct anchor.
   */
  private daysUntilDeadline(deadline: string, runDate: Date): number {
    const due = this.parseDateOnly(deadline).getTime();
    const today = this.parseDateOnly(this.runDayLocal(runDate)).getTime();
    return Math.round((due - today) / 86_400_000);
  }

  async getLifecycleForFranchiseStudent(
    studentId: number,
    franchiseId: string,
  ) {
    const student = await this.students.findLifecycleRowForFranchise(
      studentId,
      franchiseId,
    );
    if (!student) throw new StudentNotFoundError();
    return this.serializeLifecycleRow(student);
  }

  async getLifecycleForAdmin(studentId: number) {
    const student = await this.students.findLifecycleRowAdmin(studentId);
    if (!student) throw new StudentNotFoundError();
    return this.serializeLifecycleRow(student);
  }

  async listForAdmin(query: ListQueryDto = {}) {
    const page = Number(query.page ?? 1) || 1;
    const limit = Number(query.limit ?? 20) || 20;
    const result = (await this.students.listLifecycleRowsForAdmin({
      ...query,
      page: 1,
      limit: 10000,
    } as ListQueryDto)) as any;
    const rows = (result.rows ?? []).map((student: any) =>
      this.serializeLifecycleRow(student),
    );
    const status = String((query as any).status ?? "")
      .trim()
      .toUpperCase();
    const filtered =
      status && status !== "ALL"
        ? rows.filter((row: any) => row.lifecycleStatus === status)
        : rows.filter(
            (row: any) => row.lifecycleStatus !== "ACTIVE" || row.isAtRisk,
          );
    const offset = (page - 1) * limit;
    return {
      rows: filtered.slice(offset, offset + limit),
      total: filtered.length,
      page,
      limit,
    };
  }

  async extendStudent(
    studentId: number,
    extendedUntil: string,
    adminId: number,
  ) {
    const student = await this.students.findById(studentId);
    if (!student) throw new StudentNotFoundError();
    this.ensureFutureDate(extendedUntil);
    await this.students.extendLifecycle(studentId, extendedUntil, adminId);
    return this.students.findById(studentId);
  }

  async reactivateStudent(
    studentId: number,
    extendedUntil: string,
    adminId: number,
  ) {
    const student = await this.students.findById(studentId);
    if (!student) throw new StudentNotFoundError();
    this.ensureFutureDate(extendedUntil);
    await this.students.reactivateLifecycle(studentId, extendedUntil, adminId);
    return this.students.findById(studentId);
  }

  calculateDeadline(candidate: StudentLifecycleCandidate): string {
    const start = this.lifecycleStartDate(candidate);
    const durationInMonths = Number(candidate.level?.durationInMonths ?? 3);
    const baseDue = this.addMonths(start, durationInMonths);
    const graceDue = this.addMonths(baseDue, GRACE_MONTHS);
    const extendedUntil = candidate.progression.lifecycleExtendedUntil
      ? this.parseDateOnly(candidate.progression.lifecycleExtendedUntil)
      : null;
    const deadline =
      extendedUntil && extendedUntil > graceDue ? extendedUntil : graceDue;
    return this.toDateOnly(deadline);
  }

  private serializeLifecycleRow(student: any) {
    const currentProgression = student.currentProgression ?? null;
    const candidate: StudentLifecycleCandidate | null = currentProgression
      ? {
          student,
          level: student.level ?? null,
          progression: currentProgression,
          previousCompletedAt: (student as any).previousCompletedAt ?? null,
        }
      : null;
    const certificateStatus = String(
      currentProgression?.certificateStatus ?? "NONE",
    );
    const deadline = candidate ? this.calculateDeadline(candidate) : null;
    const isAtRisk = Boolean(
      candidate &&
      student.status === "active" &&
      (certificateStatus === "NONE" || certificateStatus === "REJECTED") &&
      this.isDeadlineBeforeRunDate(deadline, new Date()),
    );
    const lifecycleStatus = this.resolveLifecycleStatus(
      currentProgression?.lifecycleStatus,
      isAtRisk,
    );
    return {
      id: student.id,
      studentId: student.id,
      name: student.name,
      rollNo: student.rollNo,
      franchiseId: student.franchiseId,
      franchiseName: student.franchise?.name ?? "",
      levelId: student.levelId,
      levelName: student.level?.name ?? "",
      levelCode: student.level?.code ?? "",
      durationInMonths: student.level?.durationInMonths ?? null,
      status: student.status,
      dateOfJoining: student.dateOfJoining ?? null,
      certificateStatus,
      progressionStatus: currentProgression?.status ?? null,
      lifecycleStatus,
      isAtRisk,
      lifecycleDeadline: deadline,
      lifecycleExtendedUntil:
        currentProgression?.lifecycleExtendedUntil ?? null,
      lifecycleInvalidatedAt:
        currentProgression?.lifecycleInvalidatedAt ?? null,
      lifecycleInvalidationReason:
        currentProgression?.lifecycleInvalidationReason ?? null,
      lifecycleReactivatedAt:
        currentProgression?.lifecycleReactivatedAt ?? null,
      lifecycleManagedBy: currentProgression?.lifecycleManagedBy ?? null,
      previousLevelCompletedAt: candidate?.previousCompletedAt
        ? this.toDateOnly(new Date(candidate.previousCompletedAt))
        : null,
    };
  }

  private resolveLifecycleStatus(
    status: string | null | undefined,
    isAtRisk: boolean,
  ): StudentLifecycleStatus {
    if (isAtRisk) return "AT_RISK";
    return (status ?? "ACTIVE") as StudentLifecycleStatus;
  }

  private isPastDeadline(
    candidate: StudentLifecycleCandidate,
    runDate: Date,
  ): boolean {
    const deadline = this.calculateDeadline(candidate);
    return this.isDeadlineBeforeRunDate(deadline, runDate);
  }

  private isDeadlineBeforeRunDate(
    deadline: string | null | undefined,
    runDate: Date,
  ): boolean {
    if (!deadline) return false;
    return (
      this.parseDateOnly(deadline).getTime() <
      this.startOfDay(runDate).getTime()
    );
  }

  private lifecycleStartDate(candidate: StudentLifecycleCandidate): Date {
    // Anchor on when the previous level was completed; the current level's window
    // starts there. Falls back to the joining date for a first-level student (no
    // prior ISSUED certificate), matching the certificate-eligibility anchor.
    if (candidate.previousCompletedAt) {
      return new Date(candidate.previousCompletedAt);
    }
    if (candidate.student?.dateOfJoining) {
      return new Date(candidate.student.dateOfJoining);
    }
    return new Date(candidate.progression.createdAt);
  }

  private addMonths(date: Date, months: number): Date {
    const next = new Date(date);
    next.setMonth(next.getMonth() + months);
    return next;
  }

  private startOfDay(date: Date): Date {
    const next = new Date(date);
    next.setHours(0, 0, 0, 0);
    return next;
  }

  private parseDateOnly(value: string): Date {
    return new Date(`${value.slice(0, 10)}T00:00:00.000Z`);
  }

  private toDateOnly(value: Date): string {
    return value.toISOString().slice(0, 10);
  }

  private ensureFutureDate(date: string): void {
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const parsed = new Date(`${date}T00:00:00.000Z`);
    if (Number.isNaN(parsed.getTime()) || parsed <= today) {
      throw new StudentLifecycleExtensionInvalidError();
    }
  }
}
