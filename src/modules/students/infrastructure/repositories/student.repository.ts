import { Inject, Injectable } from "@nestjs/common";
import { Op, Sequelize, literal } from "@sequelize/core";
import { BaseRepository } from "../../../../shared-kernel/repository/base.repository";
import { Student } from "../persistence/student.model";
import { IdCardStatus } from "../../domain/entities/student.entity";
import { PaginationService } from "../../../../shared-kernel/pagination/pagination.service";
import { ListQueryDto } from "../../../../shared-kernel/pagination/pagination.dto";
import { Franchise } from "../../../franchise-network/infrastructure/persistence/franchise.model";
import { Level } from "../../../academic-catalog/infrastructure/persistence/level.model";
import { StudentLevelProgression } from '../persistence/student-level-progression.model';

@Injectable()
export class StudentRepository extends BaseRepository<Student, number> {
  constructor(
    @Inject("SEQUELIZE") s: Sequelize,
    private readonly pagination: PaginationService,
  ) {
    super(Student, s);
  }

  async listByFranchise(franchiseId: string, query: ListQueryDto) {
    const extraWhere: Record<string, unknown> = {};

    const statusVal = (query as any).status?.trim().toLowerCase();
    if (statusVal === "active") extraWhere.isActive = true;
    if (statusVal === "inactive") extraWhere.isActive = false;

    const levelIdVal = (query as any).levelId;
    if (levelIdVal && Number.isInteger(Number(levelIdVal))) {
      extraWhere.levelId = Number(levelIdVal);
    }

    const idStatusVal = (query as any).idStatus?.trim();
    if (idStatusVal) {
      extraWhere.idIssued =
        idStatusVal === "Not Issued" ? "Not Requested" : idStatusVal;
    }

    const result = await this.pagination.paginateWithQuery<Student>(Student, query, {
      staticWhere: { franchiseId },
      extraWhere: Object.keys(extraWhere).length ? extraWhere : undefined,
      searchFields: ["name", "rollNo", "email"],
      defaultSortField: "id",
      include: [{ model: Level, attributes: ["id", "name", "code", "streamId"] }],
    });

    // Attach materialsOrdered from the student's current-level progression
    if (result.rows.length > 0) {
      const pairs = result.rows.map((s) => ({ studentId: s.id, levelId: s.levelId }));
      const studentIds = pairs.map((p) => p.studentId);
      const levelIds = [...new Set(pairs.map((p) => p.levelId))];

      const progressions = (await StudentLevelProgression.findAll({
        where: {
          studentId: { [Op.in]: studentIds },
          levelId: { [Op.in]: levelIds },
        } as any,
        attributes: ['studentId', 'levelId', 'materialsOrdered'],
      } as any)) as StudentLevelProgression[];

      const progressionMap = new Map<string, boolean>();
      for (const p of progressions) {
        progressionMap.set(`${p.studentId}:${p.levelId}`, p.materialsOrdered);
      }

      for (const student of result.rows) {
        (student as any).materialsOrdered = progressionMap.get(`${student.id}:${student.levelId}`) ?? false;
      }
    }

    return result;
  }

  listForAdmin(query: ListQueryDto) {
    const staticWhere: Record<string, unknown> = {};
    const fid = (query as any).franchiseId?.trim();
    if (fid) staticWhere.franchiseId = fid;

    const extraWhere: Record<string, unknown> = {};
    const statusVal = (query as any).status?.trim().toLowerCase();
    if (statusVal === "active") extraWhere.isActive = true;
    if (statusVal === "inactive") extraWhere.isActive = false;

    const levelIdVal = (query as any).levelId;
    if (levelIdVal && Number.isInteger(Number(levelIdVal))) {
      extraWhere.levelId = Number(levelIdVal);
    }

    const idStatusVal = (query as any).idStatus?.trim();
    if (idStatusVal) {
      extraWhere.idIssued =
        idStatusVal === "Not Issued" ? "Not Requested" : idStatusVal;
    }

    return this.pagination.paginateWithQuery<Student>(Student, query, {
      staticWhere: Object.keys(staticWhere).length ? staticWhere : undefined,
      extraWhere: Object.keys(extraWhere).length ? extraWhere : undefined,
      searchFields: ["name", "rollNo", "email"],
      defaultSortField: "id",
      include: [{ model: Level, attributes: ["id", "name", "code", "streamId"] }],
    });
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

    return this.pagination.paginateWithQuery<Student>(
      Student,
      { ...query, search: undefined } as ListQueryDto,
      {
        staticWhere: { idIssued: status },
        extraWhere: Object.keys(extraWhere).length ? extraWhere : undefined,
        searchFields: [],
        defaultSortField: "id",
        include: [{ model: Franchise, attributes: ["id", "name", "address"] }],
      },
    );
  }

  async updateLevel(
    studentId: number,
    levelId: number,
    updatedBy: number,
  ): Promise<void> {
    await this.update({ id: studentId } as any, { levelId, updatedBy } as any);
  }

  async updateIdStatus(
    studentId: number,
    status: IdCardStatus,
    issuedAt: string | null,
  ): Promise<void> {
    await this.update(
      { id: studentId } as any,
      { idIssued: status, idIssueDate: issuedAt } as any,
    );
  }

  async findByIds(ids: number[]): Promise<Student[]> {
    if (!ids.length) return [];
    return this.findAll({ where: { id: { [Op.in]: ids } } as any } as any);
  }

  async countByLevelId(levelId: number): Promise<number> {
    const n = await Student.count({ where: { levelId } } as any);
    return n as unknown as number;
  }

  async findEligibleByFranchise(franchiseId: string): Promise<Student[]> {
    // Most recent issued cert across ALL levels — used to enforce the inter-level
    // cooldown after the student advances (certs from the prior level still count).
    const lastIssuedAt = `(
      SELECT MAX(slp."certificateIssuedAt")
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
        isActive: true,
        [Op.and]: literal(`(
          NOT ${hasPendingCertificate}
          AND (
            (${lastIssuedAt} IS NULL
              AND NOW() - "Student"."dateOfJoining"::timestamp
                  >= "level"."durationInMonths" * INTERVAL '1 month')
            OR (${lastIssuedAt} IS NOT NULL
              AND NOW() - ${lastIssuedAt}::timestamp
                  >= "level"."durationInMonths" * INTERVAL '1 month')
          )
        )`),
      } as any,

      attributes: {
        include: [
          [literal(lastIssuedAt), "lastCertIssuedAt"],
          [
            literal(`
              CASE
                WHEN ${lastIssuedAt} IS NULL
                  THEN 'no_certificate'
                ELSE 'duration_exceeded'
              END
            `),
            "eligibilityReason",
          ],
        ],
      },

      include: [
        {
          model: Level,
          attributes: ["id", "name", "durationInMonths"],
        },
      ],
    } as any);
  }
}
