import { Inject, Injectable } from "@nestjs/common";
import { Op, Sequelize, fn, col, literal } from "@sequelize/core";
import { CiStatus } from "@shared/enums/domain.enums";
import type { ToursCompleted } from "@shared/types/tour-state";
import { BaseRepository } from "../../../../shared-kernel/repository/base.repository";
import { PaginationService } from "../../../../shared-kernel/pagination/pagination.service";
import { buildListOptions } from "../../../../shared-kernel/pagination/filter.builder";
import {
  ListQueryDto,
  PaginatedResult,
} from "../../../../shared-kernel/pagination/pagination.dto";
import { CourseInstructor } from "../persistence/course-instructor.model";
import { CITraining } from "../../../ci-training/infrastructure/persistence/ci-training.model";
import { Franchise } from "../../../franchise-network/infrastructure/persistence/franchise.model";

export interface CIFranchiseSummaryRow {
  franchiseId: string;
  franchiseName: string;
  totalPending: number;
  totalApproved: number;
  totalRejected: number;
}

@Injectable()
export class CourseInstructorRepository extends BaseRepository<
  CourseInstructor,
  number
> {
  constructor(
    @Inject("SEQUELIZE") s: Sequelize,
    private readonly pagination: PaginationService,
  ) {
    super(CourseInstructor, s);
  }

  findByEmail(email: string) {
    return this.findOne({ email } as any);
  }

  findByPhone(phone: string) {
    const digits = phone.replace(/\D/g, "").slice(-10);
    if (!digits) return Promise.resolve(null);
    return this.findOne({
      [Op.or]: [
        { phone: digits },
        { phone: `+91${digits}` },
        { phone: { [Op.like]: `%${digits}` } },
      ],
    } as any);
  }

  /** Franchisee-dashboard count: CIs of a franchise, optionally by review status. */
  async countForFranchise(
    franchiseId: string,
    status?: CiStatus,
  ): Promise<number> {
    const where: Record<string, unknown> = { franchiseId };
    if (status != null) where.status = status;
    const n = await CourseInstructor.count({ where } as any);
    return Number(n);
  }

  async findByIds(ids: number[]): Promise<CourseInstructor[]> {
    if (!ids.length) return [];
    return this.findAll({
      where: { id: { [Op.in]: ids } } as any,
      order: [["id", "ASC"]],
    } as any);
  }

  /**
   * Bulk-import lookup: instructor codes (unique) → minimal
   * `{id, instructorCode, franchiseId}` rows. `franchiseId` is included so
   * callers can enforce cross-aggregate rules (e.g. a transfer student's
   * previous CI must belong to the same franchise).
   */
  async findByInstructorCodes(
    codes: string[],
  ): Promise<
    Array<{
      id: number;
      instructorCode: string;
      franchiseId: string;
      name: string;
    }>
  > {
    if (!codes.length) return [];
    const rows = await this.findAll({
      where: { instructorCode: { [Op.in]: codes } } as any,
      attributes: ["id", "instructorCode", "franchiseId", "name"],
    } as any);
    return rows.map((r) => ({
      id: r.id,
      instructorCode: r.instructorCode,
      franchiseId: r.franchiseId,
      name: r.name,
    }));
  }

  async listForFranchise(
    franchiseId: string,
    query: ListQueryDto,
    programId?: number,
  ): Promise<PaginatedResult<CourseInstructor>> {
    const extraWhere: Record<string, unknown> = {};
    if (query.status != null && query.status !== "")
      extraWhere.status = query.status;
    // Membership-joined, not handler-equality: attached CIs (multi-franchise)
    // appear in every attached franchise's list. The partial unique index
    // guarantees at most one ACTIVE membership row per (CI, franchise), so the
    // required join cannot duplicate rows.
    const staticWhere: Record<string, unknown> = {};
    if (programId != null) staticWhere.programId = programId;
    return this.pagination.paginateWithQuery<CourseInstructor>(
      CourseInstructor,
      query,
      {
        staticWhere,
        extraWhere,
        searchFields: ["name", "email", "phone", "instructorCode"],
        defaultSortField: "id",
        include: [
          {
            association: "franchiseMemberships",
            attributes: [],
            required: true,
            where: { franchiseId, status: "ACTIVE" },
          } as any,
          {
            model: CITraining,
            required: false,
            where: { isActive: true, isCompleted: false },
            attributes: [
              "id",
              "instructorId",
              "materialsOrdered",
              "isActive",
              "isCompleted",
              "trainingLevelId",
            ],
          } as any,
        ],
      },
    );
  }

  async listAllForAdmin(
    query: ListQueryDto,
    staticWhere: Record<string, unknown>,
    extraWhere: Record<string, unknown>,
  ): Promise<PaginatedResult<CourseInstructor>> {
    return this.pagination.paginateWithQuery<CourseInstructor>(
      CourseInstructor,
      query,
      {
        staticWhere,
        extraWhere,
        searchFields: ["name", "email", "phone", "instructorCode", "city"],
        defaultSortField: "id",
        include: [
          {
            model: Franchise,
            attributes: ["id", "name", "code"],
            required: false,
          } as any,
        ],
      },
    );
  }

  /**
   * Full filtered export read — same filters/search as {@link listAllForAdmin},
   * without pagination. Explicitly bounded (an export past 10k rows is a
   * data-warehouse job, not a CSV download).
   */
  async listAllForAdminExport(
    query: ListQueryDto,
    staticWhere: Record<string, unknown>,
    extraWhere: Record<string, unknown>,
  ): Promise<CourseInstructor[]> {
    const options = buildListOptions<CourseInstructor>(query, {
      staticWhere: Object.keys(staticWhere).length ? staticWhere : undefined,
      extraWhere: Object.keys(extraWhere).length ? extraWhere : undefined,
      searchFields: ["name", "email", "phone", "instructorCode", "city"],
      defaultSortField: "id",
    });
    return this.findAll({
      ...options,
      include: [
        {
          model: Franchise,
          attributes: ["id", "name", "code"],
          required: false,
        } as any,
      ],
      limit: 10_000,
    } as any);
  }

  async updateSignature(id: number, signaturePath: string): Promise<void> {
    await this.update(
      { id } as any,
      { ciSignature: signaturePath } as any,
    );
  }

  async updatePhotoPath(
    id: number,
    photoPath: string | null,
    updatedBy: number,
  ): Promise<void> {
    await this.update({ id } as any, { photoPath, updatedBy } as any);
  }

  async updateToursCompleted(
    id: number,
    toursCompleted: ToursCompleted,
  ): Promise<void> {
    await this.update({ id } as any, { toursCompleted } as any);
  }

  async listCISummariesForAdmin(
    query: ListQueryDto,
  ): Promise<PaginatedResult<CIFranchiseSummaryRow>> {
    const page = query.page ?? 1;
    const limit = query.limit ?? 20;
    const offset = (page - 1) * limit;

    const baseWhere: Record<string, unknown> = {
      status: { [Op.in]: ["Pending", "Approved", "Rejected"] },
    };
    const fid = query.franchiseId?.trim();
    if (fid) baseWhere.franchiseId = fid;

    const search = query.search?.trim();
    const searchOr = search
      ? {
          [Op.or]: [
            { name: { [Op.iLike]: `%${search}%` } },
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

    const idGroups = await CourseInstructor.findAll({
      attributes: ["franchiseId"],
      include: [
        {
          model: Franchise,
          attributes: [],
          required: true,
        },
      ],
      where: whereCombined as any,
      group: [col("CourseInstructor.franchiseId")],
    } as any);

    const total = idGroups.length;

    if (total === 0) {
      return { rows: [], total: 0, page, limit };
    }

    const groupRows = await CourseInstructor.findAll({
      attributes: [
        "franchiseId",
        [
          fn(
            "SUM",
            literal(
              `CASE WHEN "CourseInstructor"."status" = 'Pending' THEN 1 ELSE 0 END`,
            ),
          ),
          "totalPending",
        ],
        [
          fn(
            "SUM",
            literal(
              `CASE WHEN "CourseInstructor"."status" = 'Approved' THEN 1 ELSE 0 END`,
            ),
          ),
          "totalApproved",
        ],
        [
          fn(
            "SUM",
            literal(
              `CASE WHEN "CourseInstructor"."status" = 'Rejected' THEN 1 ELSE 0 END`,
            ),
          ),
          "totalRejected",
        ],
      ],
      include: [
        { model: Franchise, attributes: ["id", "name"], required: true },
      ],
      where: whereCombined as any,
      group: [
        col("CourseInstructor.franchiseId"),
        col("franchise.id"),
        col("franchise.name"),
      ],
      order: [[{ model: Franchise }, "name", "ASC"]],
      limit,
      offset,
      subQuery: false,
    } as any);

    const rows: CIFranchiseSummaryRow[] = groupRows.map((r: any) => {
      const plain = r.get({ plain: true }) as any;
      return {
        franchiseId: String(plain.franchiseId ?? ""),
        franchiseName: String(plain.franchise?.name ?? ""),
        totalPending: Number(plain.totalPending ?? 0),
        totalApproved: Number(plain.totalApproved ?? 0),
        totalRejected: Number(plain.totalRejected ?? 0),
      };
    });

    return { rows, total, page, limit };
  }
}
