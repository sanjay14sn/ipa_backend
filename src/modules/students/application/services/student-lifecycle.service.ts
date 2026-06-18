import { Injectable, Logger } from "@nestjs/common";
import { ListQueryDto } from "@shared/pagination/pagination.dto";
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

const MISSED_CERTIFICATE_REASON: StudentLifecycleInvalidationReason =
  "CERTIFICATE_NOT_ISSUED_AFTER_LEVEL_DURATION_GRACE";
// Inactive grace allowed on top of the level's base duration before a missed
// certificate invalidates the student: one full month (deadline = duration + 1 month).
const GRACE_MONTHS = 1;

export interface StudentLifecycleRunResult {
  success: boolean;
  invalidatedCount: number;
  studentIds: number[];
  runAt: Date;
}

@Injectable()
export class StudentLifecycleService {
  private readonly logger = new Logger(StudentLifecycleService.name);

  constructor(private readonly students: StudentRepository) {}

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
    return {
      success: true,
      invalidatedCount: studentIds.length,
      studentIds,
      runAt: new Date(),
    };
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
