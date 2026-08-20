import { Inject, Injectable } from "@nestjs/common";
import { Op, Sequelize, Transaction } from "@sequelize/core";
import { BaseRepository } from "@shared/repository/base.repository";
import { Agreement } from "../persistence/agreement.model";
import { AgreementSignatory } from "../persistence/agreement-signatory.model";
import { AgreementMapper } from "../mappers/agreement.mapper";
import {
  AgreementEntity,
  AgreementProps,
} from "../../domain/entities/agreement.entity";
import {
  IAgreementRepository,
  TxOptions,
} from "../../domain/interfaces/agreement.repository.interface";
import { ErrorException } from "@shared/errors/error-exception";
import {
  AgreementKind,
  AgreementOrigin,
  AgreementStatus,
} from "@shared/enums/domain.enums";
import { AgreementScopeConflictError } from "../../contracting.errors";
import { PaginationService } from "@shared/pagination/pagination.service";
import { ListQueryDto } from "@shared/pagination/pagination.dto";
import { Franchise } from "@franchise-network/infrastructure/persistence/franchise.model";
import { Franchisee } from "@partner-identity/infrastructure/persistence/franchisee.model";
import { CourseInstructor } from "@course-instructor/infrastructure/persistence/course-instructor.model";

/** Live = holds (or is about to hold) the scope per the partial unique indexes. */
const LIVE_STATUSES = [
  AgreementStatus.Approved,
  AgreementStatus.Active,
  AgreementStatus.Suspended,
];

/**
 * Lean projection for the daily expiry-reminder sweep — exactly the event
 * payload's field set. A read-only pass has no invariant to enforce, so it must
 * NOT reconstitute aggregates via findByIdForUpdate: that would take a row lock
 * per candidate and invite deadlocks against the expiry pass running seconds
 * earlier in the same cron tick.
 */
export type AgreementExpiryReminderRow = {
  id: number;
  kind: AgreementKind;
  franchiseId: string;
  franchiseeId: number;
  programId: number | null;
  courseInstructorId: number | null;
  expiresAt: Date;
};

/** Lean projection used for the switcher feed — avoids domain-entity reconstitution. */
export type SwitcherAgreementRow = {
  agreementId: number;
  franchiseId: string;
  franchiseeId: number;
  kind: AgreementKind;
  status: AgreementStatus;
  /** All required signatories have signed. */
  signed: boolean;
  programId: number | null;
  programName: string | null;
  programCode: string | null;
  title: string;
  tenure: number | null;
  expiresAt: Date | null;
  franchiseeSignedAt: Date | null;
  createdAt: Date | null;
  /** In force now or previously (read-side compatibility boolean). */
  paymentLinked: boolean;
};

export type PaginatedRecordRows = {
  rows: (AgreementProps & {
    franchise: { id: string; name: string } | null;
    franchisee: { id: number; name: string } | null;
    courseInstructor?: { id: number; name: string; instructorCode: string } | null;
  })[];
  total: number;
  page: number;
  limit: number;
};

const SIGNATORY_INCLUDE = {
  association: "signatories" as const,
  required: false,
};

@Injectable()
export class AgreementRepository
  extends BaseRepository<Agreement, number>
  implements IAgreementRepository
{
  constructor(
    @Inject("SEQUELIZE") s: Sequelize,
    private readonly pagination: PaginationService,
  ) {
    super(Agreement, s);
  }

  // ── plumbing ───────────────────────────────────────────────────────────────

  /**
   * Postgres 23505 on the one-live-agreement partial uniques becomes the
   * domain conflict error. Anything else rethrows untouched.
   */
  private translateScopeConflict(e: unknown): never {
    const candidates = [
      (e as { original?: { code?: string; constraint?: string } })?.original,
      (e as { parent?: { code?: string; constraint?: string } })?.parent,
      (e as { cause?: { code?: string; constraint?: string } })?.cause,
      e as { code?: string; constraint?: string },
    ];
    for (const c of candidates) {
      if (
        c?.code === "23505" &&
        (c.constraint === "uq_agreements_current" ||
          c.constraint === "uq_agreements_current_ci")
      ) {
        throw new AgreementScopeConflictError();
      }
    }
    throw e;
  }

  private async loadRow(
    where: Record<string, unknown>,
    opts?: TxOptions & { forUpdate?: boolean },
  ): Promise<Agreement | null> {
    const row = await (this.model as typeof Agreement).findOne({
      where: where as any,
      include: [SIGNATORY_INCLUDE],
      ...(opts?.transaction ? { transaction: opts.transaction } : {}),
      ...(opts?.forUpdate && opts?.transaction
        ? { lock: Transaction.LOCK.UPDATE }
        : {}),
    } as any);
    return (row as Agreement) ?? null;
  }

  private rowToProps(row: Agreement): AgreementProps {
    return AgreementMapper.toDomain(row).toProps();
  }

  private async persistSignatories(
    entity: AgreementEntity,
    agreementId: number,
    transaction?: Transaction,
  ): Promise<void> {
    const existing = (await AgreementSignatory.findAll({
      where: { agreementId } as any,
      ...(transaction ? { transaction } : {}),
    } as any)) as AgreementSignatory[];
    const byRole = new Map(existing.map((r) => [r.role, r]));
    for (const signatory of entity.toProps().signatories) {
      const values = AgreementMapper.signatoryToPersistence(
        signatory,
        agreementId,
      );
      const row = byRole.get(signatory.toProps().role);
      if (row) {
        await AgreementSignatory.update(values as any, {
          where: { id: row.id } as any,
          ...(transaction ? { transaction } : {}),
        } as any);
      } else {
        await AgreementSignatory.create(
          values as any,
          transaction ? ({ transaction } as any) : undefined,
        );
      }
    }
  }

  // ── aggregate load/save ────────────────────────────────────────────────────

  async findEntityById(
    id: number,
    opts?: TxOptions,
  ): Promise<AgreementEntity | null> {
    const row = await this.loadRow({ id }, opts);
    return row ? AgreementMapper.toDomain(row) : null;
  }

  async findByIdForUpdate(
    id: number,
    opts: { transaction: Transaction },
  ): Promise<AgreementEntity | null> {
    // Lock the root row first (no join under FOR UPDATE), then load children.
    const root = await (this.model as typeof Agreement).findOne({
      where: { id } as any,
      transaction: opts.transaction,
      lock: Transaction.LOCK.UPDATE,
    } as any);
    if (!root) return null;
    const signatories = (await AgreementSignatory.findAll({
      where: { agreementId: id } as any,
      transaction: opts.transaction,
    } as any)) as AgreementSignatory[];
    return AgreementMapper.toDomain(root as Agreement, signatories);
  }

  async findEntityByIdForFranchisee(
    id: number,
    franchiseeId: number,
  ): Promise<AgreementEntity | null> {
    const row = await this.loadRow({ id, franchiseeId });
    return row ? AgreementMapper.toDomain(row) : null;
  }

  async findEntityByIdForInstructor(
    id: number,
    instructorId: number,
  ): Promise<AgreementEntity | null> {
    const row = await this.loadRow({
      id,
      kind: AgreementKind.CI,
      courseInstructorId: instructorId,
    });
    return row ? AgreementMapper.toDomain(row) : null;
  }

  async createAgreement(
    entity: AgreementEntity,
    opts?: TxOptions,
  ): Promise<AgreementEntity> {
    const p = entity.toProps();
    if (p.id !== 0) {
      throw new ErrorException(
        "BAD_REQUEST",
        "createAgreement expects a new entity (id 0)",
      );
    }
    try {
      const row = await this.create(
        AgreementMapper.toPersistence(entity) as any,
        opts?.transaction ? ({ transaction: opts.transaction } as any) : undefined,
      );
      await this.persistSignatories(
        entity,
        (row as Agreement).id,
        opts?.transaction,
      );
      const reloaded = await this.findEntityById((row as Agreement).id, opts);
      if (!reloaded) {
        throw new ErrorException("NOT_FOUND", "Agreement missing after create");
      }
      return reloaded;
    } catch (e) {
      this.translateScopeConflict(e);
    }
  }

  async save(
    entity: AgreementEntity,
    options?: TxOptions,
  ): Promise<AgreementEntity> {
    const p = entity.toProps();
    if (!p.id) {
      throw new ErrorException("BAD_REQUEST", "Cannot save agreement without id");
    }
    try {
      await this.update(
        { id: p.id } as any,
        AgreementMapper.toPersistence(entity) as any,
        options?.transaction
          ? ({ transaction: options.transaction } as any)
          : undefined,
      );
      await this.persistSignatories(entity, p.id, options?.transaction);
      const reloaded = await this.findEntityById(p.id, options);
      if (!reloaded) {
        throw new ErrorException("NOT_FOUND", "Agreement missing after save");
      }
      return reloaded;
    } catch (e) {
      this.translateScopeConflict(e);
    }
  }

  // ── invariant-backed resolvers ─────────────────────────────────────────────

  async findCurrentForScope(
    franchiseId: string,
    programId: number | null,
    kinds: AgreementKind[],
    opts?: TxOptions & { forUpdate?: boolean },
  ): Promise<AgreementEntity | null> {
    if (opts?.forUpdate && opts.transaction) {
      const root = await (this.model as typeof Agreement).findOne({
        where: {
          franchiseId,
          programId,
          kind: { [Op.in]: kinds },
          status: { [Op.in]: LIVE_STATUSES },
        } as any,
        transaction: opts.transaction,
        lock: Transaction.LOCK.UPDATE,
        order: [["id", "DESC"]],
      } as any);
      if (!root) return null;
      const signatories = (await AgreementSignatory.findAll({
        where: { agreementId: (root as Agreement).id } as any,
        transaction: opts.transaction,
      } as any)) as AgreementSignatory[];
      return AgreementMapper.toDomain(root as Agreement, signatories);
    }
    const row = await this.loadRow(
      {
        franchiseId,
        programId,
        kind: { [Op.in]: kinds },
        status: { [Op.in]: LIVE_STATUSES },
      },
      opts,
    );
    return row ? AgreementMapper.toDomain(row) : null;
  }

  /** The deterministic current-ACTIVE lookup (students / order pricing). */
  async findCurrentActiveForScope(
    franchiseId: string,
    programId: number,
  ): Promise<AgreementProps | null> {
    const row = await this.loadRow({
      franchiseId,
      programId,
      kind: { [Op.in]: [AgreementKind.FRANCHISE, AgreementKind.PROGRAM] },
      status: AgreementStatus.Active,
    });
    return row ? this.rowToProps(row) : null;
  }

  /**
   * The live agreement for one (CI, franchise) pair. Multi-franchise CIs hold
   * one live CI agreement PER attached franchise (uq_agreements_current_ci),
   * so every "current" lookup must name the franchise.
   */
  async findCurrentByInstructorAndFranchise(
    instructorId: number,
    franchiseId: string,
    opts?: TxOptions & { forUpdate?: boolean },
  ): Promise<AgreementEntity | null> {
    if (opts?.forUpdate && opts.transaction) {
      const root = await (this.model as typeof Agreement).findOne({
        where: {
          kind: AgreementKind.CI,
          courseInstructorId: instructorId,
          franchiseId,
          status: { [Op.in]: LIVE_STATUSES },
        } as any,
        transaction: opts.transaction,
        lock: Transaction.LOCK.UPDATE,
      } as any);
      if (!root) return null;
      const signatories = (await AgreementSignatory.findAll({
        where: { agreementId: (root as Agreement).id } as any,
        transaction: opts.transaction,
      } as any)) as AgreementSignatory[];
      return AgreementMapper.toDomain(root as Agreement, signatories);
    }
    const row = await this.loadRow(
      {
        kind: AgreementKind.CI,
        courseInstructorId: instructorId,
        franchiseId,
        status: { [Op.in]: LIVE_STATUSES },
      },
      opts,
    );
    return row ? AgreementMapper.toDomain(row) : null;
  }

  /**
   * HANDLER-pin for the instructor-global reads below: only agreement rows
   * whose franchise is the CI's CURRENT handler franchise
   * (course_instructor."franchiseId"). With a single membership this is a
   * no-op; after a transfer it keeps "the CI's agreement/chain" meaning the
   * handler relationship for every legacy consumer (operational status,
   * training-plan reads, dashboards, GET /ci/agreement) with zero call-site
   * edits. Per-franchise readers use the *AndFranchise variants instead.
   */
  private static readonly HANDLER_PIN = {
    include: {
      association: "courseInstructor",
      attributes: [],
      required: true,
    },
    where: { franchiseId: { [Op.col]: "courseInstructor.franchiseId" } },
  };

  async findLatestByInstructor(
    instructorId: number,
  ): Promise<AgreementProps | null> {
    const row = await (this.model as typeof Agreement).findOne({
      where: {
        kind: AgreementKind.CI,
        courseInstructorId: instructorId,
        ...AgreementRepository.HANDLER_PIN.where,
      } as any,
      include: [SIGNATORY_INCLUDE, AgreementRepository.HANDLER_PIN.include],
      order: [["id", "DESC"]],
    } as any);
    return row ? this.rowToProps(row as Agreement) : null;
  }

  /** Latest CI agreement for one (CI, franchise) pair, any status. */
  async findLatestByInstructorAndFranchise(
    instructorId: number,
    franchiseId: string,
  ): Promise<AgreementProps | null> {
    const row = await (this.model as typeof Agreement).findOne({
      where: {
        kind: AgreementKind.CI,
        courseInstructorId: instructorId,
        franchiseId,
      } as any,
      include: [SIGNATORY_INCLUDE],
      order: [["id", "DESC"]],
    } as any);
    return row ? this.rowToProps(row as Agreement) : null;
  }

  /**
   * ALL CI agreements for one instructor across every franchise, newest
   * first — the multi-franchise panel / CI-portal list read (callers group
   * by franchiseId). Bounded like findAllByInstructor: a CI's total
   * agreement history is small.
   */
  async findAllByInstructorAnyFranchise(
    instructorId: number,
  ): Promise<AgreementProps[]> {
    const rows = await (this.model as typeof Agreement).findAll({
      where: {
        kind: AgreementKind.CI,
        courseInstructorId: instructorId,
      } as any,
      include: [SIGNATORY_INCLUDE],
      order: [["id", "DESC"]],
      limit: 100,
    } as any);
    return (rows as Agreement[]).map((row) => this.rowToProps(row));
  }

  async findAllByInstructor(instructorId: number): Promise<AgreementProps[]> {
    // Capped newest-first so the live agreement can never fall off the end,
    // then reversed — callers get the chain oldest-first.
    const rows = await (this.model as typeof Agreement).findAll({
      where: {
        kind: AgreementKind.CI,
        courseInstructorId: instructorId,
        ...AgreementRepository.HANDLER_PIN.where,
      } as any,
      include: [SIGNATORY_INCLUDE, AgreementRepository.HANDLER_PIN.include],
      order: [["id", "DESC"]],
      limit: 100,
    } as any);
    return (rows as Agreement[])
      .reverse()
      .map((row) => this.rowToProps(row));
  }

  async findLatestByInstructorIds(
    instructorIds: number[],
  ): Promise<Map<number, AgreementProps>> {
    const out = new Map<number, AgreementProps>();
    if (!instructorIds.length) return out;
    const rows = await (this.model as typeof Agreement).findAll({
      where: {
        kind: AgreementKind.CI,
        courseInstructorId: { [Op.in]: instructorIds },
        ...AgreementRepository.HANDLER_PIN.where,
      } as any,
      include: [SIGNATORY_INCLUDE, AgreementRepository.HANDLER_PIN.include],
      order: [["id", "DESC"]],
    } as any);
    for (const row of rows as Agreement[]) {
      const key = row.courseInstructorId as number;
      if (!out.has(key)) out.set(key, this.rowToProps(row));
    }
    return out;
  }

  /**
   * Instructor ids holding a live CI agreement with their HANDLER franchise
   * (optionally scoped to handler franchises). Handler-pinned so a shared CI
   * counts once, under its owner.
   */
  async findInstructorIdsWithCurrentActive(
    franchiseIds?: string[],
  ): Promise<number[]> {
    if (franchiseIds && franchiseIds.length === 0) return [];
    const where: Record<string, unknown> = {
      kind: AgreementKind.CI,
      status: AgreementStatus.Active,
      expiresAt: { [Op.gt]: new Date() },
      ...AgreementRepository.HANDLER_PIN.where,
    };
    if (franchiseIds)
      where["$courseInstructor.franchiseId$"] = { [Op.in]: franchiseIds };
    const rows = await (this.model as typeof Agreement).findAll({
      where: where as any,
      attributes: ["courseInstructorId"],
      include: [AgreementRepository.HANDLER_PIN.include],
    } as any);
    return [
      ...new Set(
        (rows as Agreement[]).map((r) => r.courseInstructorId as number),
      ),
    ];
  }

  /**
   * Latest FRANCHISE-kind agreement for the franchise, any status — the
   * operational-access guard's read. Renewals are FRANCHISE-kind rows, so the
   * newest row reflects the franchise's standing.
   */
  async findMainAgreementForFranchise(
    franchiseId: string,
  ): Promise<AgreementProps | null> {
    const row = await (this.model as typeof Agreement).findOne({
      where: { franchiseId, kind: AgreementKind.FRANCHISE } as any,
      include: [SIGNATORY_INCLUDE],
      order: [["id", "DESC"]],
    } as any);
    return row ? this.rowToProps(row as Agreement) : null;
  }

  // ── counts ─────────────────────────────────────────────────────────────────

  /**
   * Every agreement row naming the instructor, any kind/status — mirrors the
   * ON DELETE RESTRICT FK, so the CI hard-delete guard sees exactly what the
   * database would block on.
   */
  async countByInstructor(instructorId: number): Promise<number> {
    const n = await (this.model as typeof Agreement).count({
      where: { courseInstructorId: instructorId } as any,
    });
    return Number(n);
  }

  /**
   * Every issued (non-Draft) agreement row for the franchise, CI kind
   * included — the franchise hard-delete guard. Drafts are excluded because
   * the delete flow drops them itself (unsigned terms, no receivables).
   */
  async countNonDraftForFranchise(franchiseId: string): Promise<number> {
    const n = await (this.model as typeof Agreement).count({
      where: {
        franchiseId,
        status: { [Op.ne]: AgreementStatus.Draft },
      } as any,
    });
    return Number(n);
  }

  /** Franchise hard delete only: drop the unsigned Draft terms rows. */
  async deleteDraftsForFranchise(
    franchiseId: string,
    transaction?: Transaction,
  ): Promise<number> {
    return (this.model as typeof Agreement).destroy({
      where: { franchiseId, status: AgreementStatus.Draft } as any,
      ...this.getTransactionOptions(transaction),
    } as any);
  }

  /** In-force (ACTIVE) non-CI agreements for a franchise. */
  async countActiveForFranchise(franchiseId: string): Promise<number> {
    return (this.model as typeof Agreement).count({
      where: {
        franchiseId,
        status: AgreementStatus.Active,
        kind: { [Op.ne]: AgreementKind.CI },
      } as any,
    });
  }

  /**
   * Number of DISTINCT franchises that are operational (≥1 ACTIVE non-CI
   * agreement). `franchiseIds === undefined` counts all; empty array counts none.
   */
  async countDistinctFranchisesWithActiveAgreement(
    franchiseIds?: string[],
  ): Promise<number> {
    if (franchiseIds && franchiseIds.length === 0) return 0;
    const where: Record<string, unknown> = {
      status: AgreementStatus.Active,
      kind: { [Op.ne]: AgreementKind.CI },
    };
    if (franchiseIds) where.franchiseId = { [Op.in]: franchiseIds };
    return (this.model as typeof Agreement).count({
      where: where as any,
      distinct: true,
      col: "franchiseId",
    });
  }

  /**
   * Distinct franchise ids having ≥1 non-CI agreement matching the filter.
   * Filter conditions apply to the SAME agreement row: `{programId,
   * activeOnly: true}` means "ACTIVE agreement FOR that program".
   */
  async findDistinctFranchiseIdsWithAgreements(filter: {
    programId?: number;
    activeOnly?: boolean;
  }): Promise<string[]> {
    const where: Record<string, unknown> = {
      kind: { [Op.ne]: AgreementKind.CI },
    };
    if (filter.programId != null) where.programId = filter.programId;
    if (filter.activeOnly) where.status = AgreementStatus.Active;
    // Limit only bounds a runaway query; it sits far above any real-world
    // distinct-franchise count. Explicit order: the model's default
    // ORDER BY id is invalid alongside GROUP BY "franchiseId".
    const rows = (await (this.model as typeof Agreement).findAll({
      attributes: ["franchiseId"],
      where: where as any,
      group: ["franchiseId"],
      order: [["franchiseId", "ASC"]],
      raw: true,
      limit: 10_000,
    } as any)) as unknown as { franchiseId: string }[];
    return rows.map((row) => row.franchiseId);
  }

  // ── list / read model ──────────────────────────────────────────────────────

  async findPaginatedForFranchisee(
    franchiseeId: number,
    query: ListQueryDto,
    franchiseId?: string,
  ): Promise<PaginatedRecordRows> {
    const staticWhere: Record<string, unknown> = {
      franchiseeId,
      kind: { [Op.ne]: AgreementKind.CI },
    };
    if (franchiseId != null && franchiseId !== "") {
      staticWhere.franchiseId = franchiseId;
    }
    const extraWhere: Record<string, unknown> = {};
    if (query.status != null && query.status !== "") {
      extraWhere.status = query.status;
    }
    if (query.type != null && query.type !== "") {
      extraWhere.kind = query.type;
    }
    const page = await this.pagination.paginateWithQuery<Agreement>(
      Agreement,
      query,
      {
        staticWhere,
        extraWhere,
        searchFields: ["title"],
        defaultSortField: "createdAt",
        include: [
          { model: Franchise, attributes: ["id", "name"], required: false },
          { model: Franchisee, attributes: ["id", "name"], required: false },
          SIGNATORY_INCLUDE,
        ] as any,
      },
    );
    return this.toPaginatedRecordRows(page);
  }

  async findPaginatedForAdmin(
    query: ListQueryDto,
    franchiseIds?: string[],
  ): Promise<PaginatedRecordRows> {
    const staticWhere: Record<string, unknown> = {
      kind: { [Op.ne]: AgreementKind.CI },
    };
    if (franchiseIds) {
      if (franchiseIds.length === 0) {
        return { rows: [], total: 0, page: query.page ?? 1, limit: query.limit ?? 20 };
      }
      staticWhere.franchiseId = { [Op.in]: franchiseIds };
    }
    const franchiseId = query.franchiseId;
    if (franchiseId != null && franchiseId !== "") {
      if (franchiseIds && !franchiseIds.includes(franchiseId)) {
        return { rows: [], total: 0, page: query.page ?? 1, limit: query.limit ?? 20 };
      }
      staticWhere.franchiseId = franchiseId;
    }
    const extraWhere: Record<string, unknown> = {};
    if (query.status != null && query.status !== "") {
      extraWhere.status = query.status;
    }
    if (query.type != null && query.type !== "") {
      extraWhere.kind = query.type;
    }
    const page = await this.pagination.paginateWithQuery<Agreement>(
      Agreement,
      query,
      {
        staticWhere,
        extraWhere,
        searchFields: ["title"],
        defaultSortField: "createdAt",
        include: [
          { model: Franchise, attributes: ["id", "name"], required: false },
          { model: Franchisee, attributes: ["id", "name"], required: false },
          SIGNATORY_INCLUDE,
        ] as any,
      },
    );
    return this.toPaginatedRecordRows(page);
  }

  /** CI agreements for the franchisee's roster (countersign surface). */
  async findPaginatedCiForFranchisee(
    franchiseeId: number,
    query: ListQueryDto,
  ): Promise<PaginatedRecordRows> {
    // Multi-franchise owners: scope to the requested franchise when given,
    // otherwise CI agreements of every franchise they own would blend.
    const staticWhere: Record<string, unknown> = {
      franchiseeId,
      kind: AgreementKind.CI,
    };
    const franchiseId = query.franchiseId?.trim();
    if (franchiseId) staticWhere.franchiseId = franchiseId;
    const page = await this.pagination.paginateWithQuery<Agreement>(
      Agreement,
      query,
      {
        staticWhere,
        extraWhere:
          query.status != null && query.status !== ""
            ? { status: query.status }
            : {},
        searchFields: ["title"],
        defaultSortField: "id",
        include: [
          { model: Franchise, attributes: ["id", "name"], required: false },
          {
            model: CourseInstructor,
            attributes: ["id", "name", "instructorCode"],
            required: false,
          },
          SIGNATORY_INCLUDE,
        ] as any,
      },
    );
    return this.toPaginatedRecordRows(page);
  }

  /** CI agreements across franchises (admin surface, optionally scoped). */
  async findPaginatedCiForAdmin(
    query: ListQueryDto,
    franchiseIds?: string[],
  ): Promise<PaginatedRecordRows> {
    const staticWhere: Record<string, unknown> = { kind: AgreementKind.CI };
    if (franchiseIds) {
      if (franchiseIds.length === 0) {
        return { rows: [], total: 0, page: query.page ?? 1, limit: query.limit ?? 20 };
      }
      staticWhere.franchiseId = { [Op.in]: franchiseIds };
    }
    if (query.franchiseId != null && query.franchiseId !== "") {
      staticWhere.franchiseId = query.franchiseId;
    }
    const page = await this.pagination.paginateWithQuery<Agreement>(
      Agreement,
      query,
      {
        staticWhere,
        extraWhere:
          query.status != null && query.status !== ""
            ? { status: query.status }
            : {},
        searchFields: ["title"],
        defaultSortField: "id",
        include: [
          { model: Franchise, attributes: ["id", "name"], required: false },
          {
            model: CourseInstructor,
            attributes: ["id", "name", "instructorCode"],
            required: false,
          },
          SIGNATORY_INCLUDE,
        ] as any,
      },
    );
    return this.toPaginatedRecordRows(page);
  }

  private toPaginatedRecordRows(page: {
    rows: unknown[];
    total: number;
    page: number;
    limit: number;
  }): PaginatedRecordRows {
    const rows = (page.rows as Agreement[]).map((r) => {
      const fr = (r as any).franchise as { id?: string; name?: string } | null;
      const fe = (r as any).franchisee as { id?: number; name?: string } | null;
      const ci = (r as any).courseInstructor as {
        id?: number;
        name?: string;
        instructorCode?: string;
      } | null;
      return {
        ...this.rowToProps(r),
        franchise: fr
          ? { id: fr.id ?? r.franchiseId, name: fr.name?.trim() ?? "" }
          : null,
        franchisee: fe
          ? { id: fe.id ?? r.franchiseeId, name: fe.name?.trim() ?? "" }
          : null,
        courseInstructor: ci
          ? {
              id: ci.id ?? (r.courseInstructorId as number),
              name: ci.name?.trim() ?? "",
              instructorCode: ci.instructorCode ?? "",
            }
          : null,
      };
    });
    return { rows, total: page.total, page: page.page, limit: page.limit };
  }

  /**
   * Franchisee-profile read: ACTIVE, APPROVED and EXPIRED agreements so the
   * switcher covers in-force programs, ones awaiting sign+pay, AND expired
   * ones (renew view). SUPERSEDED/VOID are deliberately excluded.
   */
  async findSignedAgreementsForFranchiseDesc(
    franchiseId: string,
  ): Promise<AgreementProps[]> {
    const rows = await (this.model as typeof Agreement).findAll({
      where: {
        franchiseId,
        kind: { [Op.ne]: AgreementKind.CI },
        status: {
          [Op.in]: [
            AgreementStatus.Active,
            AgreementStatus.Approved,
            AgreementStatus.Expired,
          ],
        },
      } as any,
      include: [SIGNATORY_INCLUDE],
      order: [["id", "DESC"]],
    } as any);
    return (rows as Agreement[]).map((r) => this.rowToProps(r));
  }

  /**
   * Kept name, invariant-backed semantics: the current ACTIVE agreement for a
   * (franchise, program) — unique by index, no latest-id heuristics.
   */
  async findLatestSignedForFranchiseProgram(
    franchiseId: string,
    programId: number,
  ): Promise<AgreementProps | null> {
    return this.findCurrentActiveForScope(franchiseId, programId);
  }

  async findAllForFranchiseSwitcher(
    franchiseId: string,
    franchiseeId?: number,
  ): Promise<SwitcherAgreementRow[]> {
    const where: Record<string, unknown> = {
      franchiseId,
      kind: { [Op.ne]: AgreementKind.CI },
    };
    if (franchiseeId != null) where.franchiseeId = franchiseeId;
    const rows = await (this.model as typeof Agreement).findAll({
      where: where as any,
      include: [
        {
          association: "program" as const,
          attributes: ["id", "name", "code"],
          required: false,
        },
        SIGNATORY_INCLUDE,
      ],
      order: [["createdAt", "DESC"]],
    } as any);
    return (rows as Agreement[]).map((row) => {
      const program = (row as any).program as {
        id?: number;
        name?: string;
        code?: string;
      } | null;
      const entity = AgreementMapper.toDomain(row);
      return {
        agreementId: row.id,
        franchiseId: row.franchiseId,
        franchiseeId: row.franchiseeId,
        kind: row.kind,
        status: row.status,
        signed: entity.fullySigned,
        programId: row.programId ?? null,
        programName: program?.name ?? null,
        programCode: program?.code ?? null,
        title: row.title,
        tenure: row.tenure ?? null,
        expiresAt: row.expiresAt ?? null,
        franchiseeSignedAt: entity.franchiseeSignedAt,
        createdAt: (row as { createdAt?: Date | null }).createdAt ?? null,
        paymentLinked: row.activatedAt != null,
      };
    });
  }

  async findAllByFranchiseIdsForAdmin(
    franchiseIds: string[],
  ): Promise<AgreementProps[]> {
    if (!franchiseIds.length) return [];
    const rows = await (this.model as typeof Agreement).findAll({
      where: {
        franchiseId: { [Op.in]: franchiseIds },
        kind: { [Op.ne]: AgreementKind.CI },
      } as any,
      include: [SIGNATORY_INCLUDE],
      order: [
        ["franchiseId", "ASC"],
        ["programId", "ASC"],
        ["id", "DESC"],
      ],
    } as any);
    return (rows as Agreement[]).map((r) => this.rowToProps(r));
  }


  async findLatestDraftForFranchise(
    franchiseId: string,
  ): Promise<AgreementProps | null> {
    const row = await this.loadRow({
      franchiseId,
      status: AgreementStatus.Draft,
    });
    return row ? this.rowToProps(row) : null;
  }

  async findLatestDraftForFranchiseProgram(
    franchiseId: string,
    programId: number,
  ): Promise<AgreementProps | null> {
    const row = await (this.model as typeof Agreement).findOne({
      where: {
        franchiseId,
        status: AgreementStatus.Draft,
        programId,
      } as any,
      include: [SIGNATORY_INCLUDE],
      order: [["id", "DESC"]],
    } as any);
    return row ? this.rowToProps(row as Agreement) : null;
  }

  async findLatestDraftEntityForFranchise(
    franchiseId: string,
    programId?: number,
  ): Promise<AgreementEntity | null> {
    const where: Record<string, unknown> = {
      franchiseId,
      status: AgreementStatus.Draft,
    };
    if (programId != null) where.programId = programId;
    const row = await (this.model as typeof Agreement).findOne({
      where: where as any,
      include: [SIGNATORY_INCLUDE],
      order: [["id", "DESC"]],
    } as any);
    return row ? AgreementMapper.toDomain(row as Agreement) : null;
  }

  /**
   * Application-flow command: create the Draft FRANCHISE agreement inside the
   * public-apply transaction (franchisee+franchise+agreement atomic).
   */
  async createDraftNewFranchiseApplication(
    input: {
      franchiseId: string;
      franchiseeId: number;
      programId: number;
      title: string;
    },
    t: Transaction,
  ): Promise<AgreementProps> {
    const entity = AgreementEntity.createDraft({
      franchiseId: input.franchiseId,
      franchiseeId: input.franchiseeId,
      programId: input.programId,
      title: input.title,
    });
    const created = await this.createAgreement(entity, { transaction: t });
    return created.toProps();
  }

  /**
   * Open (live) agreement covering a franchise+program — blocks duplicate
   * program requests. Kept semantics: DRAFT counts as open too.
   */
  async findOpenByFranchiseAndProgram(
    franchiseId: string,
    programId: number,
  ): Promise<AgreementProps | null> {
    const row = await (this.model as typeof Agreement).findOne({
      where: {
        franchiseId,
        programId,
        kind: { [Op.in]: [AgreementKind.FRANCHISE, AgreementKind.PROGRAM] },
        status: {
          [Op.notIn]: [
            AgreementStatus.Void,
            AgreementStatus.Expired,
            AgreementStatus.Superseded,
          ],
        },
      } as any,
      include: [SIGNATORY_INCLUDE],
      order: [["id", "DESC"]],
    } as any);
    return row ? this.rowToProps(row as Agreement) : null;
  }

  /** Bulk full-record lookup keyed by agreement id (receivables summaries/events). */
  async findPropsByIds(ids: number[]): Promise<AgreementProps[]> {
    if (!ids.length) return [];
    const rows = await (this.model as typeof Agreement).findAll({
      where: { id: { [Op.in]: ids } } as any,
      include: [SIGNATORY_INCLUDE],
    } as any);
    return (rows as Agreement[]).map((r) => this.rowToProps(r));
  }

  /** Bulk status lookup keyed by agreement id (program-request rows, students). */
  async findStatusesByIds(
    ids: number[],
  ): Promise<Array<{ id: number; status: string }>> {
    if (!ids.length) return [];
    const rows = await (this.model as typeof Agreement).findAll({
      where: { id: { [Op.in]: ids } } as any,
      attributes: ["id", "status"],
    } as any);
    return (rows as Agreement[]).map((r) => ({ id: r.id, status: r.status }));
  }

  // ── commands with lock semantics ───────────────────────────────────────────

  /**
   * Race-safe one-time claim of the free franchise kit dispatch: only
   * succeeds while `franchiseKitOrderId` is still NULL. Returns true when
   * this caller won the claim. The same conditional write also flips the
   * readable `materialsDispatched` tag (+ timestamp) so it can never drift
   * from the dispatch order.
   */
  async claimFranchiseKitDispatch(
    agreementId: number,
    orderId: number,
    t?: Transaction,
  ): Promise<boolean> {
    const [affected] = await this.update(
      { id: agreementId, franchiseKitOrderId: null } as any,
      {
        franchiseKitOrderId: orderId,
        materialsDispatched: true,
        materialsDispatchedAt: new Date(),
      } as any,
      t ? ({ transaction: t } as any) : undefined,
    );
    return affected > 0;
  }

  /**
   * Records the path of the PDF persisted at the fully-signed moment.
   * Dedicated write (not part of `save()`/`toPersistence`) so the async
   * AGREEMENT_SIGNED listener cannot race concurrent entity saves — see the
   * note in `AgreementMapper.toDomain`.
   */
  async updateSignedPdfPath(id: number, signedPdfPath: string): Promise<void> {
    await this.update({ id } as any, { signedPdfPath } as any);
  }

  // ── expiry ─────────────────────────────────────────────────────────────────

  /**
   * Ids of agreements whose derived window lapsed: ACTIVE/SUSPENDED, plus
   * APPROVED rows (expiresAt is only ever set at the fully-signed moment, so
   * an APPROVED candidate is by construction signed-but-unpaid). Keyset
   * pagination by id; the expiry job loads → entity.expire() → saves per row.
   */
  async findExpiryCandidateIds(
    asOf: Date,
    limit: number,
    afterId?: number,
  ): Promise<number[]> {
    const where: Record<string, unknown> = {
      status: {
        [Op.in]: [
          AgreementStatus.Active,
          AgreementStatus.Suspended,
          AgreementStatus.Approved,
        ],
      },
      expiresAt: { [Op.lte]: asOf, [Op.ne]: null },
    };
    if (afterId != null) where.id = { [Op.gt]: afterId };
    const rows = await (this.model as typeof Agreement).findAll({
      where: where as any,
      attributes: ["id"],
      order: [["id", "ASC"]],
      limit,
    } as any);
    return (rows as Agreement[]).map((r) => r.id);
  }

  /**
   * The renewal parked in DRAFT against this predecessor, if an admin prepared
   * one early. At most one exists — the renewal service refuses to create a
   * second — and the expiry pass promotes it to APPROVED when the predecessor
   * lapses.
   */
  async findScheduledRenewalId(
    predecessorId: number,
    options?: TxOptions,
  ): Promise<number | null> {
    const row = await (this.model as typeof Agreement).findOne({
      where: {
        supersedesId: predecessorId,
        status: AgreementStatus.Draft,
        origin: AgreementOrigin.RENEWAL,
      } as any,
      attributes: ["id"],
      order: [["id", "ASC"]],
      ...(options?.transaction ? { transaction: options.transaction } : {}),
    } as any);
    return (row as Agreement | null)?.id ?? null;
  }

  /**
   * Reminder sweep: live rows whose window lapses inside the reminder horizon.
   *
   * `expiresAt > asOf` is load-bearing — a row that already lapsed (one the
   * expiry pass logged-and-skipped on lock contention) must never be told it is
   * "expiring soon". Shares LIVE_STATUSES with findExpiryCandidateIds via the
   * module const rather than re-listing it: the two passes read the same set by
   * construction, and a divergence would silently remind rows that can never
   * expire, or skip rows that can.
   *
   * No renewal exclusion is needed. AgreementEntity.renewFrom requires an
   * EXPIRED predecessor for FRANCHISE/PROGRAM, the CI path supersedes a live
   * predecessor in the same transaction before inserting the successor, and a
   * successor's own expiresAt stays null until fully signed — so an agreement
   * with a renewal is never live with a non-null expiresAt. LIVE_STATUSES *is*
   * the exclusion.
   *
   * Keyset pagination by id, matching the expiry pass.
   */
  async findExpiryReminderCandidates(
    asOf: Date,
    windowEnd: Date,
    limit: number,
    afterId?: number,
  ): Promise<AgreementExpiryReminderRow[]> {
    const where: Record<string, unknown> = {
      status: { [Op.in]: LIVE_STATUSES },
      expiresAt: { [Op.ne]: null, [Op.gt]: asOf, [Op.lte]: windowEnd },
    };
    if (afterId != null) where.id = { [Op.gt]: afterId };
    const rows = await (this.model as typeof Agreement).findAll({
      where: where as any,
      attributes: [
        "id",
        "kind",
        "franchiseId",
        "franchiseeId",
        "programId",
        "courseInstructorId",
        "expiresAt",
      ],
      order: [["id", "ASC"]],
      limit,
    } as any);
    return (rows as Agreement[]).map((r) => ({
      id: r.id,
      kind: r.kind,
      franchiseId: r.franchiseId,
      franchiseeId: r.franchiseeId,
      programId: r.programId ?? null,
      courseInstructorId: r.courseInstructorId ?? null,
      expiresAt: r.expiresAt as Date,
    }));
  }
}
