import { Inject, Injectable } from "@nestjs/common";
import { Op, Sequelize, Transaction, literal, fn, col } from "@sequelize/core";
import { BaseRepository } from "../../../../shared-kernel/repository/base.repository";
import { StudentLevelCertificate } from "../persistence/student-level-certificate.model";
import { Student } from "../persistence/student.model";
import { Level } from "../../../academic-catalog/infrastructure/persistence/level.model";
import { Stream } from "../../../academic-catalog/infrastructure/persistence/stream.model";
import { CourseInstructor } from "../../../course-instructor/infrastructure/persistence/course-instructor.model";
import { Franchise } from "../../../franchise-network/infrastructure/persistence/franchise.model";
import { CertificateTemplate } from "../../../certification/infrastructure/persistence/certificate-template.model";
import { PaginationService } from "../../../../shared-kernel/pagination/pagination.service";
import {
  ListQueryDto,
  type PaginatedResult,
} from "../../../../shared-kernel/pagination/pagination.dto";

/** Per-franchise certificate counts for the admin summary table. */
export interface CertificateFranchiseSummaryRow {
  franchiseId: string;
  franchiseName: string;
  totalPending: number;
  totalIssued: number;
  /** ISSUED but not yet dispatched — the pipeline's "ready" stage. */
  totalReadyToDispatch: number;
  totalDispatched: number;
  totalRejected: number;
}

/** Cross-franchise grand totals for the summary header strip. */
export interface CertificateSummaryTotals {
  totalPending: number;
  totalReadyToDispatch: number;
  totalDispatched: number;
}

/** One PENDING child row to create/heal at certificate-request time. */
export interface PendingCertificateEntry {
  progressionId: number;
  certificateTemplateId: number;
  studentId: number;
  levelId: number;
  instructorId: number | null;
  marks: number | null;
  requestDate: Date;
  createdBy: number;
}

/**
 * Repository for `student_level_certificates` — the per-progression issued-cert
 * child rows. A progression has many of these (one per attached template). This
 * is the new home for the certificate + dispatch lifecycle and the source of the
 * franchisee/admin certificate lists (one row per cert, carrying `templateName`).
 *
 * Lives in the `students` context because the child belongs to the
 * StudentLevelProgression aggregate; certification consumes it via StudentsModule.
 */
@Injectable()
export class StudentLevelCertificateRepository extends BaseRepository<
  StudentLevelCertificate,
  number
> {
  constructor(
    @Inject("SEQUELIZE") s: Sequelize,
    private readonly pagination: PaginationService,
  ) {
    super(StudentLevelCertificate, s);
  }

  /** Student hard delete only: drop the student's certificate rows. */
  async deleteAllForStudent(
    studentId: number,
    transaction?: Transaction,
  ): Promise<number> {
    return this.destroy(
      { studentId } as any,
      this.getTransactionOptions(transaction),
    );
  }

  // ── Includes / serialization (mirrors the old SLP cert contract) ────────────

  private static readonly certIncludes = [
    {
      model: Student,
      attributes: [
        "id",
        "name",
        "rollNo",
        "dateOfBirth",
        "sex",
        "standard",
        "status",
        "dateOfJoining",
        "idIssued",
        "idIssueDate",
        "franchiseId",
      ],
      include: [{ model: Franchise, attributes: ["id", "name"] }],
    },
    {
      model: Level,
      attributes: [
        "id",
        "name",
        "code",
        "totalMarks",
        "passMark",
        "displayOrder",
      ],
      include: [{ model: Stream, attributes: ["id", "name"] }],
    },
    {
      model: CourseInstructor,
      attributes: ["id", "name", "instructorCode"],
    },
    {
      model: CertificateTemplate,
      attributes: ["id", "name", "certificateTitle"],
    },
  ];

  private static readonly certStatusLabel: Record<string, string> = {
    PENDING: "Pending",
    ISSUED: "Issued",
    REJECTED: "Rejected",
    NONE: "None",
  };

  private static readonly dispatchStatusLabel: Record<string, string> = {
    NOT_DISPATCHED: "Not dispatched",
    DISPATCHED: "Dispatched",
  };

  private serializeCertRow(
    row: StudentLevelCertificate,
  ): Record<string, unknown> {
    const p = row.get({ plain: true }) as any;
    const student = p.student ?? {};
    const instructor = p.instructor ?? {};
    const franchise = student.franchise ?? {};
    const level = p.level ?? {};
    const stream = level.stream ?? {};
    const template = p.template ?? {};
    const rawDispatch = p.certificateDispatchStatus ?? "NOT_DISPATCHED";
    return {
      // `id` is the certificate handle (student_level_certificates.id).
      id: p.id,
      progressionId: p.progressionId,
      certificateTemplateId: p.certificateTemplateId,
      templateName: template.name ?? "",
      studentId: p.studentId,
      levelId: p.levelId,
      franchiseId: student.franchiseId ?? "",
      requestDate: p.certificateRequestDate ?? null,
      status:
        StudentLevelCertificateRepository.certStatusLabel[
          p.certificateStatus
        ] ?? p.certificateStatus,
      marksObtained: p.marks ?? null,
      totalMarks: level.totalMarks ?? null,
      issueDate: p.certificateIssuedAt ?? null,
      certificatePdfPath: p.certificatePdfPath ?? null,
      rejectionReason: p.rejectionReason ?? null,
      dispatchStatus:
        StudentLevelCertificateRepository.dispatchStatusLabel[rawDispatch] ??
        rawDispatch,
      dispatchedAt: p.certificateDispatchedAt ?? null,
      dispatchOrderId: p.dispatchOrderId ?? null,
      student: {
        id: student.id,
        name: student.name ?? "",
        rollNo: student.rollNo ?? "",
        dateOfBirth: student.dateOfBirth ?? "",
        sex: student.sex ?? "",
        standard: student.standard ?? "",
        status: student.status ?? "active",
        dateOfJoining: student.dateOfJoining ?? null,
        idIssued: student.idIssued ?? "",
        idIssueDate: student.idIssueDate ?? null,
        franchiseId: student.franchiseId ?? "",
      },
      instructor: {
        id: instructor.id ?? null,
        name: instructor.name ?? "",
        instructorCode: instructor.instructorCode ?? "",
      },
      franchise: {
        id: franchise.id ?? student.franchiseId ?? "",
        name: franchise.name ?? "",
      },
      level: {
        id: level.id ?? null,
        name: level.name ?? "",
        code: level.code ?? "",
        totalMarks: level.totalMarks ?? 0,
        passMark: level.passMark ?? 0,
        displayOrder: level.displayOrder ?? 0,
        stream: {
          id: stream.id ?? null,
          name: stream.name ?? "",
          code: stream.name ?? "",
        },
      },
    };
  }

  // ── Lookups ─────────────────────────────────────────────────────────────────

  /** All cert rows for a progression, with the full template loaded (for rendering). */
  async findByProgressionId(
    progressionId: number,
  ): Promise<StudentLevelCertificate[]> {
    return (await StudentLevelCertificate.findAll({
      where: { progressionId } as any,
      include: [{ model: CertificateTemplate }],
      order: [["id", "ASC"]],
    } as any)) as StudentLevelCertificate[];
  }

  /** Map certIds → their progressionIds (combined approve-and-dispatch flow). */
  async findProgressionIdsByCertIds(certIds: number[]): Promise<number[]> {
    const uniq = [...new Set(certIds.filter((id) => Number(id) > 0))];
    if (!uniq.length) return [];
    const rows = (await StudentLevelCertificate.findAll({
      where: { id: { [Op.in]: uniq } } as any,
      attributes: ["progressionId"],
    } as any)) as StudentLevelCertificate[];
    return [...new Set(rows.map((r) => r.progressionId))];
  }

  /** Single cert row with full includes (template + student/level/instructor). */
  async findByIdWithDetails(
    id: number,
  ): Promise<StudentLevelCertificate | null> {
    return (await StudentLevelCertificate.findOne({
      where: { id } as any,
      include: [
        { model: CertificateTemplate },
        { model: Student, attributes: ["id", "name", "franchiseId", "programId"] },
        { model: Level, attributes: ["id", "name", "code", "displayOrder"] },
      ],
    } as any)) as StudentLevelCertificate | null;
  }

  // ── Lifecycle writes ─────────────────────────────────────────────────────────

  /**
   * Create/heal one PENDING child row per (progression, template). Idempotent on
   * the unique (progressionId, certificateTemplateId): an existing non-ISSUED row
   * is reset to PENDING; an ISSUED row is left untouched. Manages its own
   * transaction unless one is provided.
   */
  async bulkUpsertPending(
    entries: PendingCertificateEntry[],
    opts?: { transaction?: Transaction },
  ): Promise<void> {
    if (!entries.length) return;
    const run = async (transaction: Transaction) => {
      for (const e of entries) {
        const existing = await StudentLevelCertificate.findOne({
          where: {
            progressionId: e.progressionId,
            certificateTemplateId: e.certificateTemplateId,
          } as any,
          transaction,
        } as any);
        if (existing) {
          if ((existing as any).certificateStatus === "ISSUED") continue;
          await StudentLevelCertificate.update(
            {
              certificateStatus: "PENDING",
              certificateRequestDate: e.requestDate,
              studentId: e.studentId,
              levelId: e.levelId,
              instructorId: e.instructorId,
              marks: e.marks,
              rejectionReason: null,
              updatedBy: e.createdBy,
            } as any,
            { where: { id: (existing as any).id } as any, transaction },
          );
        } else {
          await StudentLevelCertificate.create(
            {
              progressionId: e.progressionId,
              certificateTemplateId: e.certificateTemplateId,
              studentId: e.studentId,
              levelId: e.levelId,
              instructorId: e.instructorId,
              marks: e.marks,
              certificateStatus: "PENDING",
              certificateRequestDate: e.requestDate,
              createdBy: e.createdBy,
            } as any,
            { transaction },
          );
        }
      }
    };
    if (opts?.transaction) await run(opts.transaction);
    else await this.sequelize.transaction(run);
  }

  async setCertificateIssued(
    id: number,
    pdfPath: string,
    adminId: number,
    issuedAt?: Date,
  ): Promise<void> {
    await StudentLevelCertificate.update(
      {
        certificateStatus: "ISSUED",
        certificateIssuedAt: issuedAt ?? new Date(),
        certificatePdfPath: pdfPath,
        updatedBy: adminId,
      } as any,
      { where: { id } as any },
    );
  }

  async setCertificateDispatched(
    id: number,
    dispatchOrderId: number,
    dispatchedAt: Date,
    adminId: number,
  ): Promise<void> {
    await StudentLevelCertificate.update(
      {
        certificateDispatchStatus: "DISPATCHED",
        certificateDispatchedAt: dispatchedAt,
        dispatchOrderId,
        updatedBy: adminId,
      } as any,
      { where: { id } as any },
    );
  }

  async setCertificateRejected(
    id: number,
    reason: string,
    adminId: number,
  ): Promise<void> {
    await StudentLevelCertificate.update(
      {
        certificateStatus: "REJECTED",
        rejectionReason: reason,
        updatedBy: adminId,
      } as any,
      { where: { id } as any },
    );
  }

  // ── Dispatch helpers ──────────────────────────────────────────────────────────

  /** Eligibility filter: only ISSUED + NOT_DISPATCHED certs can be dispatched. */
  async findDispatchEligibleByIds(
    ids: number[],
  ): Promise<StudentLevelCertificate[]> {
    const uniq = [...new Set(ids.filter((id) => Number(id) > 0))];
    if (!uniq.length) return [];
    return (await StudentLevelCertificate.findAll({
      where: {
        id: { [Op.in]: uniq },
        certificateStatus: "ISSUED",
        certificateDispatchStatus: "NOT_DISPATCHED",
      } as any,
    } as any)) as StudentLevelCertificate[];
  }

  /** Load certs by id with student details — feeds the merge service + dispatch mirror. */
  async findByIdsForDispatch(
    ids: number[],
  ): Promise<StudentLevelCertificate[]> {
    const uniq = [...new Set(ids.filter((id) => Number(id) > 0))];
    if (!uniq.length) return [];
    return (await StudentLevelCertificate.findAll({
      where: { id: { [Op.in]: uniq } } as any,
      include: [
        {
          model: Student,
          attributes: [
            "id",
            "name",
            "rollNo",
            "dateOfBirth",
            "franchiseId",
            "programId",
          ],
        },
      ],
    } as any)) as StudentLevelCertificate[];
  }

  /** Certs currently attached to a dispatch order header (cancel/revert listener). */
  async findByDispatchOrderId(
    orderId: number,
  ): Promise<StudentLevelCertificate[]> {
    return (await StudentLevelCertificate.findAll({
      where: { dispatchOrderId: orderId } as any,
    } as any)) as StudentLevelCertificate[];
  }

  /**
   * Atomically flip many certs to DISPATCHED under one dispatch order. Caller
   * must re-fetch eligibility immediately before this call for idempotency.
   */
  async markManyDispatched(
    ids: number[],
    dispatchOrderId: number,
    dispatchedAt: Date,
    adminId: number,
    transaction: Transaction,
  ): Promise<number> {
    if (!ids.length) return 0;
    const [affected] = (await StudentLevelCertificate.update(
      {
        certificateDispatchStatus: "DISPATCHED",
        certificateDispatchedAt: dispatchedAt,
        dispatchOrderId,
        updatedBy: adminId,
      } as any,
      {
        where: {
          id: { [Op.in]: ids },
          certificateStatus: "ISSUED",
          certificateDispatchStatus: "NOT_DISPATCHED",
        } as any,
        transaction,
      } as any,
    )) as unknown as [number];
    return affected;
  }

  /**
   * Revert every cert DISPATCHED via `orderId` back to NOT_DISPATCHED. Status
   * stays ISSUED (the PDF still exists). Idempotent — only matches DISPATCHED.
   */
  async revertDispatchByOrderId(
    orderId: number,
    txn?: Transaction,
  ): Promise<number> {
    const [affected] = (await StudentLevelCertificate.update(
      {
        certificateDispatchStatus: "NOT_DISPATCHED",
        certificateDispatchedAt: null,
        dispatchOrderId: null,
      } as any,
      {
        where: {
          dispatchOrderId: orderId,
          certificateDispatchStatus: "DISPATCHED",
        } as any,
        ...(txn ? { transaction: txn } : {}),
      } as any,
    )) as unknown as [number];
    return affected;
  }

  /**
   * Bucket cert ids for the combined Approve-and-Dispatch flow:
   *  - approveIds: PENDING certs (approved before merge)
   *  - alreadyIssuedIds: ISSUED + NOT_DISPATCHED (merged as-is)
   *  - ineligible: REJECTED / NONE / already-DISPATCHED / not-found (with reason)
   */
  async classifyForApproveAndDispatch(ids: number[]): Promise<{
    approveIds: number[];
    alreadyIssuedIds: number[];
    ineligible: Array<{ id: number; reason: string }>;
  }> {
    const uniq = [...new Set(ids.filter((id) => Number(id) > 0))];
    if (!uniq.length) {
      return { approveIds: [], alreadyIssuedIds: [], ineligible: [] };
    }
    const rows = (await StudentLevelCertificate.findAll({
      where: { id: { [Op.in]: uniq } } as any,
    } as any)) as StudentLevelCertificate[];
    const byId = new Map(rows.map((r) => [r.id, r]));
    const approveIds: number[] = [];
    const alreadyIssuedIds: number[] = [];
    const ineligible: Array<{ id: number; reason: string }> = [];
    for (const id of ids) {
      const r = byId.get(id);
      if (!r) {
        ineligible.push({ id, reason: "NOT_FOUND" });
        continue;
      }
      if (r.certificateStatus === "PENDING") {
        approveIds.push(id);
      } else if (
        r.certificateStatus === "ISSUED" &&
        r.certificateDispatchStatus === "NOT_DISPATCHED"
      ) {
        alreadyIssuedIds.push(id);
      } else {
        ineligible.push({
          id,
          reason: `status=${r.certificateStatus}, dispatch=${r.certificateDispatchStatus}`,
        });
      }
    }
    return { approveIds, alreadyIssuedIds, ineligible };
  }

  // ── Admin / franchise lists ────────────────────────────────────────────────

  async listDispatchEligibleForAdmin(query: ListQueryDto) {
    const include = this._certAdminInclude(query);
    const extraWhere: Record<string, unknown> = {
      certificateStatus: "ISSUED",
      certificateDispatchStatus: "NOT_DISPATCHED",
    };
    const result =
      await this.pagination.paginateWithQuery<StudentLevelCertificate>(
        StudentLevelCertificate,
        query,
        { extraWhere, searchFields: [], defaultSortField: "id", include },
      );
    return { ...result, rows: result.rows.map((r) => this.serializeCertRow(r)) };
  }

  async listApproveAndDispatchEligibleForAdmin(query: ListQueryDto) {
    const include = this._certAdminInclude(query);
    const extraWhere: Record<string, unknown> = {
      [Op.or]: [
        { certificateStatus: "PENDING" },
        {
          certificateStatus: "ISSUED",
          certificateDispatchStatus: "NOT_DISPATCHED",
        },
      ],
    };
    const result =
      await this.pagination.paginateWithQuery<StudentLevelCertificate>(
        StudentLevelCertificate,
        query,
        { extraWhere, searchFields: [], defaultSortField: "id", include },
      );
    return { ...result, rows: result.rows.map((r) => this.serializeCertRow(r)) };
  }

  async listCertificatesForFranchise(franchiseId: string, query: ListQueryDto) {
    const studentIds = await this.studentIdsForFranchise(franchiseId);
    if (!studentIds.length) return this.emptyPage(query);

    const extraWhere: Record<string, unknown> = {
      studentId: { [Op.in]: studentIds },
      certificateStatus: { [Op.ne]: "NONE" },
    };
    const rawStatus = (query as any).status as string | undefined;
    if (rawStatus) extraWhere.certificateStatus = rawStatus.toUpperCase();

    const result =
      await this.pagination.paginateWithQuery<StudentLevelCertificate>(
        StudentLevelCertificate,
        query,
        {
          extraWhere,
          searchFields: [],
          defaultSortField: "id",
          include: StudentLevelCertificateRepository.certIncludes,
        },
      );
    return { ...result, rows: result.rows.map((r) => this.serializeCertRow(r)) };
  }

  async listCertificatesForStudent(
    studentId: number,
    franchiseId: string,
    query: ListQueryDto,
  ) {
    const studentIds = await this.studentIdsForFranchise(franchiseId);
    if (!studentIds.includes(studentId)) return this.emptyPage(query);

    const result =
      await this.pagination.paginateWithQuery<StudentLevelCertificate>(
        StudentLevelCertificate,
        query,
        {
          staticWhere: { studentId },
          extraWhere: { certificateStatus: { [Op.ne]: "NONE" } },
          searchFields: [],
          defaultSortField: "id",
          include: StudentLevelCertificateRepository.certIncludes,
        },
      );
    return { ...result, rows: result.rows.map((r) => this.serializeCertRow(r)) };
  }

  async listCertificatesForStudentAdmin(
    studentId: number,
    query: ListQueryDto,
  ) {
    const result =
      await this.pagination.paginateWithQuery<StudentLevelCertificate>(
        StudentLevelCertificate,
        query,
        {
          staticWhere: { studentId },
          extraWhere: { certificateStatus: { [Op.ne]: "NONE" } },
          searchFields: [],
          defaultSortField: "id",
          include: StudentLevelCertificateRepository.certIncludes,
        },
      );
    return { ...result, rows: result.rows.map((r) => this.serializeCertRow(r)) };
  }

  async listCertificatesForAdmin(query: ListQueryDto) {
    let extraWhere: Record<string, unknown> = {};
    const rawStatus = (query as any).status as string | undefined;
    if (rawStatus?.trim() && rawStatus.trim().toLowerCase() !== "all") {
      extraWhere.certificateStatus = rawStatus.toUpperCase();
    } else {
      extraWhere.certificateStatus = { [Op.ne]: "NONE" };
    }

    // Must merge before the search Op.and wrap below, or the key is lost.
    const rawDispatch = query.dispatchStatus?.trim().toUpperCase();
    if (rawDispatch === "NOT_DISPATCHED" || rawDispatch === "DISPATCHED") {
      extraWhere.certificateDispatchStatus = rawDispatch;
    }

    const search = query.search?.trim();
    if (search) {
      const like = `%${search}%`;
      const searchOr = {
        [Op.or]: [
          Sequelize.where(Sequelize.col("student.name"), { [Op.iLike]: like }),
          Sequelize.where(Sequelize.col("student.rollNo"), { [Op.iLike]: like }),
          Sequelize.where(Sequelize.col("student.franchise.name"), {
            [Op.iLike]: like,
          }),
          Sequelize.where(Sequelize.col("instructor.name"), {
            [Op.iLike]: like,
          }),
        ],
      };
      extraWhere = { [Op.and]: [extraWhere, searchOr] };
    }

    const include = this._certAdminInclude(query);
    const result =
      await this.pagination.paginateWithQuery<StudentLevelCertificate>(
        StudentLevelCertificate,
        { ...query, search: undefined } as ListQueryDto,
        { extraWhere, searchFields: [], defaultSortField: "id", include },
      );
    return { ...result, rows: result.rows.map((r) => this.serializeCertRow(r)) };
  }

  async listCertificateSummariesForAdmin(
    query: ListQueryDto,
  ): Promise<
    PaginatedResult<CertificateFranchiseSummaryRow> & {
      totals: CertificateSummaryTotals;
    }
  > {
    const page = query.page ?? 1;
    const limit = query.limit ?? 20;
    const offset = (page - 1) * limit;

    const sumCase = (condition: string) =>
      fn(
        "SUM",
        literal(`CASE WHEN ${condition} THEN 1 ELSE 0 END`),
      );
    const pendingCase = `"StudentLevelCertificate"."certificateStatus" = 'PENDING'`;
    const readyCase = `"StudentLevelCertificate"."certificateStatus" = 'ISSUED' AND "StudentLevelCertificate"."certificateDispatchStatus" = 'NOT_DISPATCHED'`;
    const dispatchedCase = `"StudentLevelCertificate"."certificateStatus" = 'ISSUED' AND "StudentLevelCertificate"."certificateDispatchStatus" = 'DISPATCHED'`;

    const studentWhere = this.certAdminStudentWhereForSummary(query);
    const slcWhere: Record<string, unknown> = {
      certificateStatus: { [Op.ne]: "NONE" },
    };

    // Also carries the pipeline sums so the cross-franchise grand totals need
    // no extra query — this group-by already scans every matching franchise.
    const countRows = await StudentLevelCertificate.findAll({
      attributes: [
        [col("student.franchiseId"), "franchiseId"],
        [sumCase(pendingCase), "totalPending"],
        [sumCase(readyCase), "totalReadyToDispatch"],
        [sumCase(dispatchedCase), "totalDispatched"],
      ],
      include: [
        {
          model: Student,
          attributes: [],
          required: true,
          ...(studentWhere ? { where: studentWhere } : {}),
          include: [{ model: Franchise, attributes: [], required: true }],
        },
      ],
      where: slcWhere as any,
      group: [col("student.franchiseId")],
    } as any);
    const total = countRows.length;
    const totals: CertificateSummaryTotals = countRows.reduce(
      (acc, r: any) => {
        const plain = r.get({ plain: true }) as any;
        acc.totalPending += Number(plain.totalPending ?? 0);
        acc.totalReadyToDispatch += Number(plain.totalReadyToDispatch ?? 0);
        acc.totalDispatched += Number(plain.totalDispatched ?? 0);
        return acc;
      },
      { totalPending: 0, totalReadyToDispatch: 0, totalDispatched: 0 },
    );
    if (total === 0) return { rows: [], total: 0, page, limit, totals };

    const groupRows = await StudentLevelCertificate.findAll({
      attributes: [
        [col("student.franchiseId"), "franchiseId"],
        [sumCase(pendingCase), "totalPending"],
        [
          sumCase(`"StudentLevelCertificate"."certificateStatus" = 'ISSUED'`),
          "totalIssued",
        ],
        [sumCase(readyCase), "totalReadyToDispatch"],
        [sumCase(dispatchedCase), "totalDispatched"],
        [
          sumCase(`"StudentLevelCertificate"."certificateStatus" = 'REJECTED'`),
          "totalRejected",
        ],
      ],
      include: [
        {
          model: Student,
          attributes: [],
          required: true,
          ...(studentWhere ? { where: studentWhere } : {}),
          include: [
            { model: Franchise, attributes: ["id", "name"], required: true },
          ],
        },
      ],
      where: slcWhere as any,
      group: [
        col("student.franchiseId"),
        col("student.franchise.id"),
        col("student.franchise.name"),
      ],
      order: [[col("student.franchise.name"), "ASC"]],
      limit,
      offset,
      subQuery: false,
    } as any);

    const rows: CertificateFranchiseSummaryRow[] = groupRows.map((r: any) => {
      const plain = r.get({ plain: true }) as any;
      return {
        franchiseId: String(plain.franchiseId ?? ""),
        franchiseName: String(
          plain.franchiseName ?? plain.student?.franchise?.name ?? "",
        ),
        totalPending: Number(plain.totalPending ?? 0),
        totalIssued: Number(plain.totalIssued ?? 0),
        totalReadyToDispatch: Number(plain.totalReadyToDispatch ?? 0),
        totalDispatched: Number(plain.totalDispatched ?? 0),
        totalRejected: Number(plain.totalRejected ?? 0),
      };
    });

    const franchiseIds = [
      ...new Set(rows.map((row) => row.franchiseId).filter(Boolean)),
    ];
    if (franchiseIds.length > 0) {
      const franchises = (await Franchise.findAll({
        where: { id: { [Op.in]: franchiseIds } } as any,
        attributes: ["id", "name"],
      } as any)) as Franchise[];
      const nameById = new Map(franchises.map((f) => [f.id, f.name]));
      for (const row of rows) {
        const name = nameById.get(row.franchiseId);
        if (name != null && String(name).trim() !== "") {
          row.franchiseName = String(name);
        } else if (!row.franchiseName.trim()) {
          row.franchiseName = row.franchiseId
            ? `Franchise ${row.franchiseId}`
            : "";
        }
      }
    }

    return { rows, total, page, limit, totals };
  }

  // ── Private include / scope helpers ─────────────────────────────────────────

  private _certStudentInclude(franchiseId?: string) {
    const where: Record<string, unknown> = {};
    const fid = franchiseId?.trim();
    if (fid) where.franchiseId = fid;
    return {
      model: Student,
      attributes: [
        "id", "name", "rollNo", "dateOfBirth", "sex", "standard",
        "status", "dateOfJoining", "idIssued", "idIssueDate", "franchiseId",
      ],
      required: true,
      ...(Object.keys(where).length ? { where } : {}),
      include: [{ model: Franchise, attributes: ["id", "name"] }],
    };
  }

  private _certAdminInclude(query: ListQueryDto) {
    return [
      this._certStudentInclude(query.franchiseId),
      StudentLevelCertificateRepository.certIncludes[1], // Level → Stream
      StudentLevelCertificateRepository.certIncludes[2], // Instructor
      StudentLevelCertificateRepository.certIncludes[3], // Template (name)
    ];
  }

  private certAdminStudentWhereForSummary(
    query: ListQueryDto,
  ): Record<string, unknown> | undefined {
    const fid = query.franchiseId?.trim();
    const search = query.search?.trim();
    const w: Record<string, unknown> = {};
    if (fid) w.franchiseId = fid;
    if (search) {
      const like = `%${search}%`;
      (w as any)[Op.or] = [
        { name: { [Op.iLike]: like } },
        { rollNo: { [Op.iLike]: like } },
        { "$franchise.name$": { [Op.iLike]: like } },
      ];
    }
    return Object.keys(w).length ? w : undefined;
  }

  private async studentIdsForFranchise(franchiseId: string): Promise<number[]> {
    const students = (await Student.findAll({
      where: { franchiseId } as any,
      attributes: ["id"],
    } as any)) as Student[];
    return students.map((s) => s.id);
  }

  private emptyPage(query: ListQueryDto) {
    const page = query.page ?? 1;
    const limit = query.limit ?? 20;
    return Promise.resolve({ rows: [], total: 0, page, limit });
  }
}
