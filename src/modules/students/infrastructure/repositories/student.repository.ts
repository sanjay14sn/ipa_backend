import { Inject, Injectable } from "@nestjs/common";
import { Op, Sequelize, literal, fn, col } from "@sequelize/core";
import { BaseRepository } from "../../../../shared-kernel/repository/base.repository";
import { Student } from "../persistence/student.model";
import {
  IdCardStatus,
  StudentLifecycleInvalidationReason,
} from "../../domain/entities/student.entity";
import type { StudentStatus } from "../../domain/entities/student.entity";
import { PaginationService } from "../../../../shared-kernel/pagination/pagination.service";
import { buildListOptions } from "../../../../shared-kernel/pagination/filter.builder";
import {
  ListQueryDto,
  PaginatedResult,
} from "../../../../shared-kernel/pagination/pagination.dto";
import { Franchise } from "../../../franchise-network/infrastructure/persistence/franchise.model";
import { Level } from "../../../academic-catalog/infrastructure/persistence/level.model";
import { Stream } from "../../../academic-catalog/infrastructure/persistence/stream.model";
import { StudentLevelProgression } from "../persistence/student-level-progression.model";

/** Per-franchise ID card queue counts for admin summary table. */
export interface IdCardFranchiseSummaryRow {
  franchiseId: string;
  franchiseName: string;
  totalRequested: number;
  totalIssued: number;
}

export interface StudentLifecycleCandidate {
  student: Student;
  level: Level | null;
  progression: StudentLevelProgression;
  /** Most recent ISSUED completion date (the prior level's completedAt); null on the first level. */
  previousCompletedAt: Date | null;
}

@Injectable()
export class StudentRepository extends BaseRepository<Student, number> {
  constructor(
    @Inject("SEQUELIZE") s: Sequelize,
    private readonly pagination: PaginationService,
  ) {
    super(Student, s);
  }

  async listByFranchise(
    franchiseId: string,
    query: ListQueryDto,
    programId?: number,
  ) {
    const extraWhere: Record<string, unknown> = {};

    const statusVal = (query as any).status?.trim().toLowerCase() as StudentStatus | "all" | undefined;
    if (statusVal && statusVal !== "all") extraWhere.status = statusVal;

    const levelIdVal = (query as any).levelId;
    if (levelIdVal && Number.isInteger(Number(levelIdVal))) {
      extraWhere.levelId = Number(levelIdVal);
    }

    const idStatusVal = (query as any).idStatus?.trim();
    if (idStatusVal) {
      extraWhere.idIssued =
        idStatusVal === "Not Issued" ? "Not Requested" : idStatusVal;
    }

    const staticWhere: Record<string, unknown> = { franchiseId };
    if (programId != null) staticWhere.programId = programId;

    const result = await this.pagination.paginateWithQuery<Student>(
      Student,
      query,
      {
        staticWhere,
        extraWhere: Object.keys(extraWhere).length ? extraWhere : undefined,
        searchFields: ["name", "rollNo", "email"],
        defaultSortField: "id",
        include: [
          {
            model: Level,
            attributes: ["id", "name", "code", "streamId", "displayOrder", "durationInMonths"],
            include: [{ model: Stream, attributes: ["id", "name"] }],
          },
        ],
      },
    );

    // Attach materialsOrdered from the student's latest progression row.
    // We order by id DESC and take the first match per student so that after
    // certificate issuance (which creates a new row for the next level) we always
    // read the newest enrollment, not an older completed-level row.
    if (result.rows.length > 0) {
      const studentIds = result.rows.map((s) => s.id);

      const progressions = (await StudentLevelProgression.findAll({
        where: { studentId: { [Op.in]: studentIds } } as any,
        attributes: ["studentId", "materialsOrdered"],
        order: [["id", "DESC"]],
      } as any)) as StudentLevelProgression[];

      const progressionMap = new Map<number, boolean>();
      for (const p of progressions) {
        if (!progressionMap.has(p.studentId)) {
          progressionMap.set(p.studentId, p.materialsOrdered);
        }
      }

      for (const student of result.rows) {
        (student as any).materialsOrdered =
          progressionMap.get(student.id) ?? false;
      }
    }

    return result;
  }

  /** Shared filter-building for the admin list and its CSV export. */
  private buildAdminListWhere(
    query: ListQueryDto,
    visibleFranchiseIds?: string[] | null,
  ) {
    const staticWhere: Record<string, unknown> = {};
    const fid = (query as any).franchiseId?.trim();
    if (fid) staticWhere.franchiseId = fid;
    if (visibleFranchiseIds != null) {
      // Intersect with any explicit filter so a staff admin cannot widen their
      // own scope by passing ?franchiseId= for a franchise they cannot see.
      const allowed = fid
        ? visibleFranchiseIds.filter((id) => id === fid)
        : visibleFranchiseIds;
      staticWhere.franchiseId = { [Op.in]: allowed };
    }

    const extraWhere: Record<string, unknown> = {};
    const statusVal = (query as any).status?.trim().toLowerCase() as StudentStatus | "all" | undefined;
    if (statusVal && statusVal !== "all") extraWhere.status = statusVal;

    const levelIdVal = (query as any).levelId;
    if (levelIdVal && Number.isInteger(Number(levelIdVal))) {
      extraWhere.levelId = Number(levelIdVal);
    }

    const programIdVal = (query as any).programId;
    if (programIdVal && Number.isInteger(Number(programIdVal))) {
      extraWhere.programId = Number(programIdVal);
    }

    const idStatusVal = (query as any).idStatus?.trim();
    if (idStatusVal) {
      extraWhere.idIssued =
        idStatusVal === "Not Issued" ? "Not Requested" : idStatusVal;
    }

    return { staticWhere, extraWhere };
  }

  private adminListInclude() {
    return [
      { model: Franchise, attributes: ["id", "name"] },
      {
        model: Level,
        attributes: ["id", "name", "code", "streamId", "displayOrder"],
        include: [{ model: Stream, attributes: ["id", "name"] }],
      },
    ];
  }

  /**
   * @param visibleFranchiseIds `null` = unrestricted (super admin). An array
   * restricts the result to those franchises; an EMPTY array must therefore
   * match nothing, not everything.
   */
  listForAdmin(query: ListQueryDto, visibleFranchiseIds?: string[] | null) {
    const { staticWhere, extraWhere } = this.buildAdminListWhere(
      query,
      visibleFranchiseIds,
    );
    return this.pagination.paginateWithQuery<Student>(Student, query, {
      staticWhere: Object.keys(staticWhere).length ? staticWhere : undefined,
      extraWhere: Object.keys(extraWhere).length ? extraWhere : undefined,
      searchFields: ["name", "rollNo", "email"],
      defaultSortField: "id",
      include: this.adminListInclude(),
    });
  }

  /**
   * Every row matching the admin list filters, unpaginated (CSV export) —
   * findPaginated clamps to MAX_PAGE_LIMIT. The 10_000 ceiling satisfies the
   * architecture findAll budget.
   */
  async listAllForAdminExport(
    query: ListQueryDto,
    visibleFranchiseIds?: string[] | null,
  ): Promise<Student[]> {
    const { staticWhere, extraWhere } = this.buildAdminListWhere(
      query,
      visibleFranchiseIds,
    );
    const options = buildListOptions<Student>(query, {
      staticWhere: Object.keys(staticWhere).length ? staticWhere : undefined,
      extraWhere: Object.keys(extraWhere).length ? extraWhere : undefined,
      searchFields: ["name", "rollNo", "email"],
      defaultSortField: "id",
    });
    return this.findAll({
      ...options,
      include: this.adminListInclude(),
      limit: 10_000,
    });
  }

  async listLifecycleRowsForAdmin(query: ListQueryDto) {
    const staticWhere: Record<string, unknown> = {};
    const fid = (query as any).franchiseId?.trim();
    if (fid) staticWhere.franchiseId = fid;

    const result = await this.pagination.paginateWithQuery<Student>(
      Student,
      query,
      {
        staticWhere: Object.keys(staticWhere).length ? staticWhere : undefined,
        searchFields: ["name", "rollNo", "email"],
        defaultSortField: "id",
        include: [
          { model: Franchise, attributes: ["id", "name"] },
          {
            model: Level,
            attributes: [
              "id",
              "name",
              "code",
              "streamId",
              "displayOrder",
              "durationInMonths",
            ],
          },
        ],
      },
    );
    await this.attachCurrentProgressions(result.rows);
    return result;
  }

  /** One student with franchise + level + current progression (for lifecycle read API). */
  async findLifecycleRowForFranchise(
    studentId: number,
    franchiseId: string,
  ): Promise<Student | null> {
    const student = (await Student.findOne({
      where: { id: studentId, franchiseId } as any,
      include: [
        { model: Franchise, attributes: ["id", "name"] },
        {
          model: Level,
          attributes: [
            "id",
            "name",
            "code",
            "streamId",
            "displayOrder",
            "durationInMonths",
          ],
        },
      ],
    } as any)) as Student | null;
    if (!student) return null;
    await this.attachCurrentProgressions([student]);
    return student;
  }

  /** One student with franchise + level + current progression (admin lifecycle read — no franchise scope). */
  async findLifecycleRowAdmin(studentId: number): Promise<Student | null> {
    const student = (await Student.findOne({
      where: { id: studentId } as any,
      include: [
        { model: Franchise, attributes: ["id", "name"] },
        {
          model: Level,
          attributes: [
            "id",
            "name",
            "code",
            "streamId",
            "displayOrder",
            "durationInMonths",
          ],
        },
      ],
    } as any)) as Student | null;
    if (!student) return null;
    await this.attachCurrentProgressions([student]);
    return student;
  }

  listByIdStatus(status: IdCardStatus, query: ListQueryDto) {
    const search = query.search?.trim();
    const extraWhere: Record<string, unknown> = {};

    if (search) {
      (extraWhere as any)[Op.or as unknown as string] = [
        { name: { [Op.iLike]: `%${search}%` } },
        { rollNo: { [Op.iLike]: `%${search}%` } },
        Sequelize.where(Sequelize.col("franchise.name"), {
          [Op.iLike]: `%${search}%`,
        }),
      ];
    }

    const staticWhere: Record<string, unknown> = { idIssued: status };
    const fid = query.franchiseId?.trim();
    if (fid) staticWhere.franchiseId = fid;

    return this.pagination.paginateWithQuery<Student>(
      Student,
      { ...query, search: undefined } as ListQueryDto,
      {
        staticWhere,
        extraWhere: Object.keys(extraWhere).length ? extraWhere : undefined,
        searchFields: [],
        defaultSortField: "id",
        include: [{ model: Franchise, attributes: ["id", "name", "address"] }],
      },
    );
  }

  /** Paginated list of students in any of the given ID-card states (admin expansion "All"). */
  listByIdStatusesForAdmin(statuses: IdCardStatus[], query: ListQueryDto) {
    const search = query.search?.trim();
    const extraWhere: Record<string, unknown> = {};

    if (search) {
      (extraWhere as any)[Op.or as unknown as string] = [
        { name: { [Op.iLike]: `%${search}%` } },
        { rollNo: { [Op.iLike]: `%${search}%` } },
        Sequelize.where(Sequelize.col("franchise.name"), {
          [Op.iLike]: `%${search}%`,
        }),
      ];
    }

    const staticWhere: Record<string, unknown> = {
      idIssued: { [Op.in]: statuses },
    };
    const fid = query.franchiseId?.trim();
    if (fid) staticWhere.franchiseId = fid;

    return this.pagination.paginateWithQuery<Student>(
      Student,
      { ...query, search: undefined } as ListQueryDto,
      {
        staticWhere,
        extraWhere: Object.keys(extraWhere).length ? extraWhere : undefined,
        searchFields: [],
        defaultSortField: "id",
        include: [{ model: Franchise, attributes: ["id", "name", "address"] }],
      },
    );
  }

  /** Franchise-level counts for requested vs issued ID cards (admin hub outer table). */
  async listIdCardSummariesForAdmin(
    query: ListQueryDto,
  ): Promise<PaginatedResult<IdCardFranchiseSummaryRow>> {
    const page = query.page ?? 1;
    const limit = query.limit ?? 20;
    const offset = (page - 1) * limit;

    const baseWhere: Record<string, unknown> = {
      idIssued: { [Op.in]: ["Requested", "Issued"] },
    };
    const fid = query.franchiseId?.trim();
    if (fid) baseWhere.franchiseId = fid;

    const search = query.search?.trim();
    const searchOr = search
      ? {
          [Op.or]: [
            { name: { [Op.iLike]: `%${search}%` } },
            { rollNo: { [Op.iLike]: `%${search}%` } },
            Sequelize.where(Sequelize.col("franchise.name"), {
              [Op.iLike]: `%${search}%`,
            }),
          ],
        }
      : null;

    const whereCombined =
      searchOr != null
        ? ({ [Op.and]: [baseWhere, searchOr] } as Record<string, unknown>)
        : baseWhere;

    const idGroups = await Student.findAll({
      attributes: ["franchiseId"],
      include: [
        {
          model: Franchise,
          attributes: [],
          required: true,
        },
      ],
      where: whereCombined as any,
      group: [col("Student.franchiseId")],
    } as any);

    const total = idGroups.length;

    if (total === 0) {
      return { rows: [], total: 0, page, limit };
    }

    const groupRows = await Student.findAll({
      attributes: [
        "franchiseId",
        [
          fn(
            "SUM",
            literal(
              `CASE WHEN "Student"."idIssued" = 'Requested' THEN 1 ELSE 0 END`,
            ),
          ),
          "totalRequested",
        ],
        [
          fn(
            "SUM",
            literal(
              `CASE WHEN "Student"."idIssued" = 'Issued' THEN 1 ELSE 0 END`,
            ),
          ),
          "totalIssued",
        ],
      ],
      include: [
        { model: Franchise, attributes: ["id", "name"], required: true },
      ],
      where: whereCombined as any,
      group: [
        col("Student.franchiseId"),
        col("franchise.id"),
        col("franchise.name"),
      ],
      order: [[{ model: Franchise }, "name", "ASC"]],
      limit,
      offset,
      subQuery: false,
    } as any);

    const rows: IdCardFranchiseSummaryRow[] = groupRows.map((r: any) => {
      const plain = r.get({ plain: true }) as any;
      return {
        franchiseId: String(plain.franchiseId ?? ""),
        franchiseName: String(plain.franchise?.name ?? ""),
        totalRequested: Number(plain.totalRequested ?? 0),
        totalIssued: Number(plain.totalIssued ?? 0),
      };
    });

    return { rows, total, page, limit };
  }

  async updateLevel(
    studentId: number,
    levelId: number,
    updatedBy: number,
  ): Promise<void> {
    await this.update({ id: studentId } as any, { levelId, updatedBy } as any);
  }

  async updatePhotoPath(
    studentId: number,
    photoPath: string | null,
    updatedBy: number,
  ): Promise<void> {
    await this.update({ id: studentId } as any, { photoPath, updatedBy } as any);
  }

  async updateIdStatus(
    studentId: number,
    status: IdCardStatus,
    issuedAt: string | null,
    idRequestedAt?: Date | null,
  ): Promise<void> {
    const patch: Record<string, unknown> = {
      idIssued: status,
      idIssueDate: issuedAt,
    };
    if (idRequestedAt !== undefined) {
      patch.idRequestedAt = idRequestedAt;
    }
    await this.update({ id: studentId } as any, patch as any);
  }

  async findByIds(ids: number[]): Promise<Student[]> {
    if (!ids.length) return [];
    return this.findAll({ where: { id: { [Op.in]: ids } } as any } as any);
  }

  async markCompleted(studentId: number, updatedBy: number): Promise<void> {
    await this.update(
      { id: studentId } as any,
      { status: "completed", updatedBy } as any,
    );
  }

  async countByLevelId(levelId: number): Promise<number> {
    const n = await Student.count({ where: { levelId } } as any);
    return n as unknown as number;
  }

  /** Franchisee-dashboard count: all students of the franchise. */
  async countForFranchise(franchiseId: string): Promise<number> {
    const n = await Student.count({ where: { franchiseId } } as any);
    return Number(n);
  }

  async findLifecycleInvalidationCandidates(): Promise<
    StudentLifecycleCandidate[]
  > {
    const students = (await Student.findAll({
      where: { status: "active" } as any,
      include: [
        {
          model: Level,
          attributes: ["id", "name", "code", "durationInMonths"],
        },
      ],
    } as any)) as Student[];

    if (!students.length) return [];

    const studentIds = students.map((s) => s.id);
    const progressions = (await StudentLevelProgression.findAll({
      where: {
        studentId: { [Op.in]: studentIds },
        certificateStatus: { [Op.in]: ["NONE", "REJECTED"] },
      } as any,
      order: [["id", "DESC"]],
    } as any)) as StudentLevelProgression[];
    const byStudentLevel = new Map<string, StudentLevelProgression>();
    for (const progression of progressions) {
      const key = `${progression.studentId}:${progression.levelId}`;
      if (!byStudentLevel.has(key)) byStudentLevel.set(key, progression);
    }

    const completionMap = await this.getLatestIssuedCompletionMap(studentIds);

    return students
      .map((student) => {
        const progression = byStudentLevel.get(
          `${student.id}:${student.levelId}`,
        );
        if (!progression) return null;
        return {
          student,
          level: (student as any).level ?? null,
          progression,
          previousCompletedAt: completionMap.get(student.id) ?? null,
        };
      })
      .filter((row): row is StudentLifecycleCandidate => row != null);
  }

  async markLifecycleInvalidated(
    studentIds: number[],
    input: {
      reason: StudentLifecycleInvalidationReason;
      managedBy: number | null;
    },
  ): Promise<void> {
    if (!studentIds.length) return;
    const now = new Date();
    const deactivateDate = now.toISOString().slice(0, 10);
    await this.sequelize.transaction(async (transaction) => {
      const students = (await Student.findAll({
        where: { id: { [Op.in]: studentIds }, status: "active" } as any,
        attributes: ["id", "levelId"],
        transaction,
      } as any)) as Student[];
      for (const student of students) {
        await StudentLevelProgression.update(
          {
            lifecycleStatus: "INVALIDATED",
            lifecycleInvalidatedAt: now,
            lifecycleInvalidationReason: input.reason,
            lifecycleManagedBy: input.managedBy,
            updatedBy: input.managedBy,
          } as any,
          {
            where: {
              studentId: student.id,
              levelId: student.levelId,
              certificateStatus: { [Op.in]: ["NONE", "REJECTED"] },
            } as any,
            transaction,
          },
        );
        await Student.update(
          {
            status: "inactive",
            deactivateDate,
            updatedBy: input.managedBy,
          } as any,
          { where: { id: student.id, status: "active" } as any, transaction },
        );
      }
    });
  }

  async extendLifecycle(
    studentId: number,
    extendedUntil: string,
    adminId: number,
  ): Promise<void> {
    const student = (await Student.findOne({
      where: { id: studentId } as any,
      attributes: ["id", "levelId"],
    } as any)) as Student | null;
    if (!student) return;
    await StudentLevelProgression.update(
      {
        lifecycleStatus: "EXTENDED",
        lifecycleExtendedUntil: extendedUntil,
        lifecycleManagedBy: adminId,
        updatedBy: adminId,
      } as any,
      { where: { studentId: student.id, levelId: student.levelId } as any },
    );
  }

  async reactivateLifecycle(
    studentId: number,
    extendedUntil: string,
    adminId: number,
  ): Promise<void> {
    const now = new Date();
    await this.sequelize.transaction(async (transaction) => {
      const student = (await Student.findOne({
        where: { id: studentId } as any,
        attributes: ["id", "levelId"],
        transaction,
      } as any)) as Student | null;
      if (!student) return;
      await StudentLevelProgression.update(
        {
          lifecycleStatus: "REACTIVATED",
          lifecycleExtendedUntil: extendedUntil,
          lifecycleReactivatedAt: now,
          lifecycleManagedBy: adminId,
          updatedBy: adminId,
        } as any,
        {
          where: { studentId: student.id, levelId: student.levelId } as any,
          transaction,
        },
      );
      await Student.update(
        {
          status: "active",
          deactivateDate: null,
          updatedBy: adminId,
        } as any,
        { where: { id: student.id } as any, transaction },
      );
    });
  }

  private async attachCurrentProgressions(students: Student[]): Promise<void> {
    if (!students.length) return;
    const studentIds = students.map((s) => s.id);
    const progressions = (await StudentLevelProgression.findAll({
      where: { studentId: { [Op.in]: studentIds } } as any,
      order: [["id", "DESC"]],
    } as any)) as StudentLevelProgression[];
    const byStudentLevel = new Map<string, StudentLevelProgression>();
    for (const progression of progressions) {
      const key = `${progression.studentId}:${progression.levelId}`;
      if (!byStudentLevel.has(key)) byStudentLevel.set(key, progression);
    }

    const completionMap = await this.getLatestIssuedCompletionMap(studentIds);

    for (const student of students) {
      (student as any).currentProgression =
        byStudentLevel.get(`${student.id}:${student.levelId}`) ?? null;
      (student as any).previousCompletedAt =
        completionMap.get(student.id) ?? null;
    }
  }

  /**
   * Most recent ISSUED completion date per student (the prior level's completedAt).
   * Mirrors the anchor used by getCertificateCompletionWindows / findEligibleByFranchise
   * so invalidation deadlines stay consistent with certificate eligibility. One bulk
   * query keyed by Op.in; DESC + first-wins per student = MAX(completedAt).
   */
  private async getLatestIssuedCompletionMap(
    studentIds: number[],
  ): Promise<Map<number, Date>> {
    if (!studentIds.length) return new Map();
    const issuedRows = (await StudentLevelProgression.findAll({
      where: {
        studentId: { [Op.in]: studentIds },
        certificateStatus: "ISSUED",
      } as any,
      order: [["completedAt", "DESC"]],
      attributes: ["studentId", "completedAt"],
    } as any)) as StudentLevelProgression[];
    const map = new Map<number, Date>();
    for (const row of issuedRows) {
      const sid = Number(row.studentId);
      if (!map.has(sid) && row.completedAt) {
        map.set(sid, new Date(row.completedAt));
      }
    }
    return map;
  }

  async getCertificateCompletionWindows(
    studentIds: number[],
    franchiseId: string,
  ): Promise<Map<number, Date>> {
    if (!studentIds.length) return new Map();

    // 1. Bulk fetch students with their level's duration
    const students = await Student.findAll({
      where: { id: { [Op.in]: studentIds }, franchiseId } as any,
      attributes: ['id', 'dateOfJoining', 'levelId'],
      include: [
        {
          model: Level,
          attributes: ['durationInMonths'],
          required: true,
        },
      ],
    } as any) as any[];

    // 2. Bulk fetch the most recent ISSUED completedAt per student (single query)
    const issuedRows = await StudentLevelProgression.findAll({
      where: {
        studentId: { [Op.in]: studentIds },
        certificateStatus: 'ISSUED',
      } as any,
      order: [['completedAt', 'DESC']],
      attributes: ['studentId', 'completedAt'],
    } as any) as any[];

    // 3. Build a map: studentId → latest completedAt (first row per student due to DESC order)
    const lastCompletedAtMap = new Map<number, Date>();
    for (const row of issuedRows) {
      const sid = Number(row.studentId);
      if (!lastCompletedAtMap.has(sid) && row.completedAt) {
        lastCompletedAtMap.set(sid, new Date(row.completedAt));
      }
    }

    // 4. Compute minDate per student
    const result = new Map<number, Date>();
    for (const s of students) {
      const anchor: Date = lastCompletedAtMap.get(Number(s.id))
        ?? new Date(s.dataValues?.dateOfJoining ?? s.dateOfJoining);
      const durationInMonths: number = s.level?.durationInMonths ?? s.dataValues?.level?.durationInMonths ?? 0;
      const minDate = new Date(anchor);
      minDate.setMonth(minDate.getMonth() + durationInMonths);
      result.set(Number(s.id), minDate);
    }

    return result;
  }

  async findEligibleByFranchise(franchiseId: string): Promise<Student[]> {
    // Most recent issued cert across ALL levels — used to enforce the inter-level
    // cooldown after the student advances (certs from the prior level still count).
    const lastCompletedAt = `(
      SELECT MAX(slp."completedAt")
      FROM student_level_progressions slp
      WHERE slp."studentId" = "Student"."id"
        AND slp."certificateStatus" = 'ISSUED'
    )`;

    const hasPendingCertificate = `EXISTS (
      SELECT 1
      FROM student_level_progressions slp
      WHERE slp."studentId" = "Student"."id"
        AND slp."levelId" = "Student"."levelId"
        AND slp."certificateStatus" = 'PENDING'
    )`;

    return Student.findAll({
      where: {
        franchiseId,
        status: "active",
        [Op.and]: literal(`(
          NOT ${hasPendingCertificate}
          AND (
            (${lastCompletedAt} IS NULL
              AND NOW() - "Student"."dateOfJoining"::timestamp
                  >= "level"."durationInMonths" * INTERVAL '1 month')
            OR (${lastCompletedAt} IS NOT NULL
              AND NOW() - ${lastCompletedAt}::timestamp
                  >= "level"."durationInMonths" * INTERVAL '1 month')
          )
        )`),
      } as any,

      attributes: {
        include: [
          [literal(lastCompletedAt), "lastCertIssuedAt"],
          [
            literal(`
              CASE
                WHEN ${lastCompletedAt} IS NULL
                  THEN 'no_certificate'
                ELSE 'duration_exceeded'
              END
            `),
            "eligibilityReason",
          ],
          [
            literal(`(COALESCE(${lastCompletedAt}, "Student"."dateOfJoining"::timestamp) + "level"."durationInMonths" * INTERVAL '1 month')`),
            "minCompletionDate",
          ],
        ],
      },

      include: [
        {
          model: Level,
          attributes: ["id", "name", "code", "durationInMonths"],
          include: [{ model: Stream, attributes: ["id", "name"] }],
        },
      ],
    } as any);
  }

  private authProfileIncludes() {
    return [
      { association: "franchise", attributes: ["name", "address", "city"] },
      {
        association: "level",
        attributes: ["name", "streamId"],
        include: [{ association: "stream", attributes: ["name"] }],
      },
    ];
  }

  async findForMobileLogin(mobile: string, password: string): Promise<Student | null> {
    return (await Student.findOne({
      where: {
        [Op.or]: [{ fatherContactNo: mobile }, { motherContactNo: mobile }],
        password,
      },
      include: this.authProfileIncludes(),
    } as any)) as Student | null;
  }

  async findAuthProfileById(studentId: number): Promise<Student | null> {
    return (await Student.findOne({
      where: { id: studentId },
      include: this.authProfileIncludes(),
    } as any)) as Student | null;
  }
}
