import { Inject, Injectable } from "@nestjs/common";
import { Op, Sequelize, literal, fn, col } from "@sequelize/core";
import { BaseRepository } from "../../../../shared-kernel/repository/base.repository";
import { Transaction } from "@sequelize/core";
import {
  StudentLevelProgression,
  StudentLevelProgressionStatus,
  CertificateStatus,
} from "../persistence/student-level-progression.model";
import { Student } from "../persistence/student.model";
import { Level } from "../../../academic-catalog/infrastructure/persistence/level.model";
import { Stream } from "../../../academic-catalog/infrastructure/persistence/stream.model";
import { CourseInstructor } from "../../../course-instructor/infrastructure/persistence/course-instructor.model";
import { Franchise } from "../../../franchise-network/infrastructure/persistence/franchise.model";
import { PaginationService } from "../../../../shared-kernel/pagination/pagination.service";
import {
  ListQueryDto,
  type PaginatedResult,
} from "../../../../shared-kernel/pagination/pagination.dto";

/** Per-franchise certificate request counts for admin summary table. */
export interface CertificateFranchiseSummaryRow {
  franchiseId: string;
  franchiseName: string;
  totalPending: number;
  totalIssued: number;
  totalRejected: number;
}

@Injectable()
export class StudentLevelProgressionRepository extends BaseRepository<
  StudentLevelProgression,
  number
> {
  constructor(
    @Inject("SEQUELIZE") s: Sequelize,
    private readonly pagination: PaginationService,
  ) {
    super(StudentLevelProgression, s);
  }

  /** Student hard delete only: drop the student's whole progression history. */
  async deleteAllForStudent(
    studentId: number,
    transaction?: Transaction,
  ): Promise<number> {
    return this.destroy(
      { studentId } as any,
      this.getTransactionOptions(transaction),
    );
  }

  async findByStudentAndLevel(
    studentId: number,
    levelId: number,
  ): Promise<StudentLevelProgression | null> {
    return this.findOne({ studentId, levelId } as any);
  }

  /**
   * Ownership-scoped lookup: folds the owning student into the WHERE so a
   * progression id from another student cannot be addressed even when the
   * caller legitimately owns `studentId`. Mirrors
   * StudentRepository.findLifecycleRowForFranchise.
   */
  async findByIdForStudent(
    id: number,
    studentId: number,
  ): Promise<StudentLevelProgression | null> {
    return this.findOne({ id, studentId } as any);
  }

  async findAllByStudent(
    studentId: number,
  ): Promise<StudentLevelProgression[]> {
    return this.findAll({ where: { studentId } as any } as any);
  }

  /**
   * Franchisee-dashboard count: progressions with ANY certificate activity
   * (status != NONE) for the franchise's students.
   */
  async countCertificatesForFranchise(franchiseId: string): Promise<number> {
    const n = await StudentLevelProgression.count({
      include: [
        { model: Student, where: { franchiseId } as any, required: true },
      ],
      where: { certificateStatus: { [Op.ne]: "NONE" } } as any,
    } as any);
    return Number(n);
  }

  /** Franchisee-dashboard count: PENDING certificate requests for the franchise. */
  async countPendingCertificatesForFranchise(
    franchiseId: string,
  ): Promise<number> {
    const n = await StudentLevelProgression.count({
      include: [
        { model: Student, where: { franchiseId } as any, required: true },
      ],
      where: { certificateStatus: "PENDING" } as any,
    } as any);
    return Number(n);
  }

  /** For order dispatch UI: progression row with level + instructor for marks/CI display */
  async findByIdsWithLevelAndInstructor(
    ids: number[],
  ): Promise<StudentLevelProgression[]> {
    const uniq = [...new Set(ids.filter((id) => Number(id) > 0))];
    if (!uniq.length) return [];
    return StudentLevelProgression.findAll({
      where: { id: { [Op.in]: uniq } } as any,
      include: [
        {
          model: Level,
          attributes: ["id", "name", "code", "totalMarks", "passMark"],
        },
        {
          model: CourseInstructor,
          attributes: ["id", "name", "instructorCode"],
        },
      ],
    } as any) as Promise<StudentLevelProgression[]>;
  }

  /** Returns a map of studentId → progression row for a list of (studentId, levelId) pairs. */
  async findByStudentLevelPairs(
    pairs: Array<{ studentId: number; levelId: number }>,
  ): Promise<Map<number, StudentLevelProgression>> {
    if (!pairs.length) return new Map();
    const studentIds = pairs.map((p) => p.studentId);
    const levelIds = [...new Set(pairs.map((p) => p.levelId))];
    const rows = (await StudentLevelProgression.findAll({
      where: {
        studentId: { [Op.in]: studentIds },
        levelId: { [Op.in]: levelIds },
      } as any,
    } as any)) as StudentLevelProgression[];
    const map = new Map<number, StudentLevelProgression>();
    for (const row of rows) {
      const match = pairs.find(
        (p) => p.studentId === row.studentId && p.levelId === row.levelId,
      );
      if (match) map.set(row.studentId, row);
    }
    return map;
  }

  async setMaterialsOrdered(
    studentIds: number[],
    levelIds: number[],
  ): Promise<void> {
    if (!studentIds.length) return;
    await StudentLevelProgression.update(
      { materialsOrdered: true, materialsOrderedAt: new Date() } as any,
      {
        where: {
          studentId: { [Op.in]: studentIds },
          levelId: { [Op.in]: levelIds },
        } as any,
      },
    );
  }

  async clearMaterialsOrdered(
    studentIds: number[],
    levelIds: number[],
  ): Promise<void> {
    if (!studentIds.length || !levelIds.length) return;
    await StudentLevelProgression.update(
      { materialsOrdered: false, materialsOrderedAt: null } as any,
      {
        where: {
          studentId: { [Op.in]: studentIds },
          levelId: { [Op.in]: levelIds },
        } as any,
      },
    );
  }

  async updateStatus(
    id: number,
    status: StudentLevelProgressionStatus,
    extra: Partial<
      Pick<StudentLevelProgression, "marks" | "completedAt" | "updatedBy">
    >,
  ): Promise<void> {
    await StudentLevelProgression.update({ status, ...extra } as any, {
      where: { id } as any,
    });
  }

  // ── Certificate helpers ─────────────────────────────────────────────────────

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
    row: StudentLevelProgression,
  ): Record<string, unknown> {
    const p = row.get({ plain: true }) as any;
    const student = p.student ?? {};
    const instructor = p.instructor ?? {};
    const franchise = student.franchise ?? {};
    const level = p.level ?? {};
    const stream = level.stream ?? {};
    const rawDispatch = p.certificateDispatchStatus ?? "NOT_DISPATCHED";
    return {
      id: p.id,
      studentId: p.studentId,
      levelId: p.levelId,
      franchiseId: student.franchiseId ?? "",
      requestDate: p.certificateRequestDate ?? null,
      status:
        StudentLevelProgressionRepository.certStatusLabel[
          p.certificateStatus
        ] ?? p.certificateStatus,
      marksObtained: p.marks ?? null,
      // `totalMarks` lives on the Level — progressions no longer carry it.
      totalMarks: level.totalMarks ?? null,
      issueDate: p.certificateIssuedAt ?? null,
      certificatePdfPath: p.certificatePdfPath ?? null,
      rejectionReason: p.rejectionReason ?? null,
      dispatchStatus:
        StudentLevelProgressionRepository.dispatchStatusLabel[rawDispatch] ??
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

  // ── Certificate methods ─────────────────────────────────────────────────────

  /**
   * Set certificateStatus = PENDING and enter marks for a batch of students.
   * Matches existing SLP rows by (studentId, levelId). `totalMarks` is no
   * longer accepted — it's intrinsic to the Level and read from there.
   *
   * If opts.transaction is provided, reuses it; otherwise opens a new transaction.
   */
  async bulkSetCertificatePending(
    entries: Array<{
      studentId: number;
      levelId: number;
      instructorId: number;
      marksObtained: number | null;
      updatedBy: number;
      completedAt: Date;
    }>,
    opts?: { transaction?: Transaction },
  ): Promise<void> {
    if (!entries.length) return;

    const run = async (transaction: Transaction) => {
      for (const entry of entries) {
        const [affected] = (await StudentLevelProgression.update(
          {
            certificateStatus: "PENDING",
            certificateRequestDate: new Date(),
            completedAt: entry.completedAt,
            marks: entry.marksObtained ?? null,
            instructorId: entry.instructorId,
            updatedBy: entry.updatedBy,
          } as any,
          {
            where: {
              studentId: entry.studentId,
              levelId: entry.levelId,
            } as any,
            transaction,
          },
        )) as unknown as [number];
        if (!affected) {
          throw new Error(
            `No progression row found for student ${entry.studentId} at level ${entry.levelId}`,
          );
        }
      }
    };

    if (opts?.transaction) {
      await run(opts.transaction);
    } else {
      await this.sequelize.transaction(run);
    }
  }

  async setCertificateIssued(
    id: number,
    pdfPath: string,
    adminId: number,
    issuedAt?: Date,
  ): Promise<void> {
    await StudentLevelProgression.update(
      {
        certificateStatus: "ISSUED",
        certificateIssuedAt: issuedAt ?? new Date(),
        certificatePdfPath: pdfPath,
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
    await StudentLevelProgression.update(
      {
        certificateStatus: "REJECTED",
        rejectionReason: reason,
        updatedBy: adminId,
      } as any,
      { where: { id } as any },
    );
  }

  // ── Dispatch helpers ────────────────────────────────────────────────────────

  /** Eligibility filter: only ISSUED+NOT_DISPATCHED rows can be bulk-dispatched. */
  async findDispatchEligibleByIds(
    ids: number[],
  ): Promise<StudentLevelProgression[]> {
    const uniq = [...new Set(ids.filter((id) => Number(id) > 0))];
    if (!uniq.length) return [];
    return (await StudentLevelProgression.findAll({
      where: {
        id: { [Op.in]: uniq },
        certificateStatus: "ISSUED",
        certificateDispatchStatus: "NOT_DISPATCHED",
      } as any,
    } as any)) as StudentLevelProgression[];
  }

  /** Load rows by id with student details — used by the merge service to read PDF paths. */
  async findByIdsForDispatch(
    ids: number[],
  ): Promise<StudentLevelProgression[]> {
    const uniq = [...new Set(ids.filter((id) => Number(id) > 0))];
    if (!uniq.length) return [];
    return (await StudentLevelProgression.findAll({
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
    } as any)) as StudentLevelProgression[];
  }

  /**
   * Find SLP rows currently attached to a specific dispatch order header,
   * regardless of dispatch state. Used by the order-cancel revert listener.
   */
  async findByDispatchOrderId(
    orderId: number,
  ): Promise<StudentLevelProgression[]> {
    return (await StudentLevelProgression.findAll({
      where: { dispatchOrderId: orderId } as any,
    } as any)) as StudentLevelProgression[];
  }

  /**
   * Revert every SLP that's currently DISPATCHED via `orderId` back to
   * NOT_DISPATCHED (clears timestamp + FK). Status remains ISSUED — the PDF
   * still exists; only the physical hand-off is undone.
   *
   * Idempotent: the WHERE clause only matches DISPATCHED rows, so a replay
   * affects 0 rows. Returns the affected count so the caller can decide
   * whether to emit per-row events.
   */
  async revertDispatchByOrderId(
    orderId: number,
    txn?: Transaction,
  ): Promise<number> {
    const [affected] = (await StudentLevelProgression.update(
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
   * Bucket input ids for the combined Approve-and-Dispatch flow:
   *  - approveIds: PENDING rows (will be approved before merging)
   *  - alreadyIssuedIds: ISSUED + NOT_DISPATCHED (will be merged as-is)
   *  - ineligible: REJECTED / NONE / already-DISPATCHED / not-found (with reason)
   *
   * Preserves input order in each bucket so the UI can map back to selections.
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
    const rows = (await StudentLevelProgression.findAll({
      where: { id: { [Op.in]: uniq } } as any,
    } as any)) as StudentLevelProgression[];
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

  /** Admin list of dispatch-eligible certificates, paginated, filterable. */
  async listDispatchEligibleForAdmin(query: ListQueryDto) {
    const include = this._certAdminInclude(query);

    const extraWhere: Record<string, unknown> = {
      certificateStatus: "ISSUED",
      certificateDispatchStatus: "NOT_DISPATCHED",
    };

    const result =
      await this.pagination.paginateWithQuery<StudentLevelProgression>(
        StudentLevelProgression,
        query,
        {
          extraWhere,
          searchFields: [],
          defaultSortField: "id",
          include,
        },
      );
    return {
      ...result,
      rows: result.rows.map((r) => this.serializeCertRow(r)),
    };
  }

  /**
   * Like `listDispatchEligibleForAdmin` but widened to include PENDING rows
   * so the combined Approve-and-Dispatch modal can show certs that aren't
   * yet issued. Eligibility = PENDING OR (ISSUED + NOT_DISPATCHED).
   */
  async listApproveAndDispatchEligibleForAdmin(query: ListQueryDto) {
    const include = this._certAdminInclude(query);

    // PENDING is eligible regardless of dispatch state (dispatch is meaningless
    // before issuance). ISSUED is only eligible if not already dispatched.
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
      await this.pagination.paginateWithQuery<StudentLevelProgression>(
        StudentLevelProgression,
        query,
        {
          extraWhere,
          searchFields: [],
          defaultSortField: "id",
          include,
        },
      );
    return {
      ...result,
      rows: result.rows.map((r) => this.serializeCertRow(r)),
    };
  }

  /**
   * Atomically flip many SLP rows to DISPATCHED with the same dispatchOrderId.
   * All rows in one dispatch share the same order header, so this is a single
   * UPDATE — not a loop. Caller is responsible for re-fetching eligibility
   * BEFORE this call to guarantee idempotency.
   */
  async markManyDispatched(
    ids: number[],
    dispatchOrderId: number,
    dispatchedAt: Date,
    adminId: number,
    transaction: Transaction,
  ): Promise<number> {
    if (!ids.length) return 0;
    const [affected] = (await StudentLevelProgression.update(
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

  /** List certificate-related SLP rows for a franchise (joins through students). */
  async listCertificatesForFranchise(franchiseId: string, query: ListQueryDto) {
    const studentIds = await this.studentIdsForFranchise(franchiseId);
    if (!studentIds.length) return this.emptyPage(query);

    const extraWhere: Record<string, unknown> = {
      studentId: { [Op.in]: studentIds },
      certificateStatus: { [Op.ne]: "NONE" },
    };
    const rawStatus = (query as any).status as string | undefined;
    if (rawStatus) {
      // accept both frontend label ("Pending") and DB value ("PENDING")
      extraWhere.certificateStatus = rawStatus.toUpperCase();
    }

    const result =
      await this.pagination.paginateWithQuery<StudentLevelProgression>(
        StudentLevelProgression,
        query,
        {
          extraWhere,
          searchFields: [],
          defaultSortField: "id",
          include: StudentLevelProgressionRepository.certIncludes,
        },
      );
    return {
      ...result,
      rows: result.rows.map((r) => this.serializeCertRow(r)),
    };
  }

  /** List certificate-related SLP rows for a specific student in a franchise. */
  async listCertificatesForStudent(
    studentId: number,
    franchiseId: string,
    query: ListQueryDto,
  ) {
    const studentIds = await this.studentIdsForFranchise(franchiseId);
    if (!studentIds.includes(studentId)) return this.emptyPage(query);

    const result =
      await this.pagination.paginateWithQuery<StudentLevelProgression>(
        StudentLevelProgression,
        query,
        {
          staticWhere: { studentId },
          extraWhere: { certificateStatus: { [Op.ne]: "NONE" } },
          searchFields: [],
          defaultSortField: "id",
          include: StudentLevelProgressionRepository.certIncludes,
        },
      );
    return {
      ...result,
      rows: result.rows.map((r) => this.serializeCertRow(r)),
    };
  }

  /** List certificate-related SLP rows for a specific student (admin — no franchise scope). */
  async listCertificatesForStudentAdmin(
    studentId: number,
    query: ListQueryDto,
  ) {
    const result =
      await this.pagination.paginateWithQuery<StudentLevelProgression>(
        StudentLevelProgression,
        query,
        {
          staticWhere: { studentId },
          extraWhere: { certificateStatus: { [Op.ne]: "NONE" } },
          searchFields: [],
          defaultSortField: "id",
          include: StudentLevelProgressionRepository.certIncludes,
        },
      );
    return {
      ...result,
      rows: result.rows.map((r) => this.serializeCertRow(r)),
    };
  }

  /** List all certificate-related SLP rows for admin. */
  async listCertificatesForAdmin(query: ListQueryDto) {
    let extraWhere: Record<string, unknown> = {};
    const rawStatus = (query as any).status as string | undefined;
    if (rawStatus?.trim() && rawStatus.trim().toLowerCase() !== "all") {
      extraWhere.certificateStatus = rawStatus.toUpperCase();
    } else {
      extraWhere.certificateStatus = { [Op.ne]: "NONE" };
    }

    const search = query.search?.trim();
    if (search) {
      const like = `%${search}%`;
      const searchOr = {
        [Op.or]: [
          Sequelize.where(Sequelize.col("student.name"), { [Op.iLike]: like }),
          Sequelize.where(Sequelize.col("student.rollNo"), {
            [Op.iLike]: like,
          }),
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
      await this.pagination.paginateWithQuery<StudentLevelProgression>(
        StudentLevelProgression,
        { ...query, search: undefined } as ListQueryDto,
        {
          extraWhere,
          searchFields: [],
          defaultSortField: "id",
          include,
        },
      );
    return {
      ...result,
      rows: result.rows.map((r) => this.serializeCertRow(r)),
    };
  }

  /** Franchise-level certificate counts for admin hub outer table. */
  async listCertificateSummariesForAdmin(
    query: ListQueryDto,
  ): Promise<PaginatedResult<CertificateFranchiseSummaryRow>> {
    const page = query.page ?? 1;
    const limit = query.limit ?? 20;
    const offset = (page - 1) * limit;

    const studentWhere = this.certAdminStudentWhereForSummary(query);
    const slpWhere: Record<string, unknown> = {
      certificateStatus: { [Op.ne]: "NONE" },
    };

    const countRows = await StudentLevelProgression.findAll({
      attributes: [[col("student.franchiseId"), "franchiseId"]],
      include: [
        {
          model: Student,
          attributes: [],
          required: true,
          ...(studentWhere ? { where: studentWhere } : {}),
          include: [{ model: Franchise, attributes: [], required: true }],
        },
      ],
      where: slpWhere as any,
      group: [col("student.franchiseId")],
    } as any);
    const total = countRows.length;

    if (total === 0) {
      return { rows: [], total: 0, page, limit };
    }

    const groupRows = await StudentLevelProgression.findAll({
      attributes: [
        [col("student.franchiseId"), "franchiseId"],
        [
          fn(
            "SUM",
            literal(
              `CASE WHEN "StudentLevelProgression"."certificateStatus" = 'PENDING' THEN 1 ELSE 0 END`,
            ),
          ),
          "totalPending",
        ],
        [
          fn(
            "SUM",
            literal(
              `CASE WHEN "StudentLevelProgression"."certificateStatus" = 'ISSUED' THEN 1 ELSE 0 END`,
            ),
          ),
          "totalIssued",
        ],
        [
          fn(
            "SUM",
            literal(
              `CASE WHEN "StudentLevelProgression"."certificateStatus" = 'REJECTED' THEN 1 ELSE 0 END`,
            ),
          ),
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
      where: slpWhere as any,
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

    return { rows, total, page, limit };
  }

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
      StudentLevelProgressionRepository.certIncludes[1],
      StudentLevelProgressionRepository.certIncludes[2],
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
