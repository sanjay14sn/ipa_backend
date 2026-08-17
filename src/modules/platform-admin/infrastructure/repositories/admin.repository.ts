import { Inject, Injectable } from "@nestjs/common";
import { Op, Sequelize } from "@sequelize/core";
import { BaseRepository } from "@shared/repository/base.repository";
import type { ToursCompleted } from "@shared/types/tour-state";
import type {
  AdminDisplayReader,
  AdminDisplayRef,
} from "../../index-contracts";
import { Admin } from "../persistence/admin.model";
import { buildListOptions } from "@shared/pagination/filter.builder";
import {
  ListQueryDto,
  PaginatedResult,
} from "@shared/pagination/pagination.dto";

@Injectable()
export class AdminRepository
  extends BaseRepository<Admin, number>
  implements AdminDisplayReader
{
  constructor(@Inject("SEQUELIZE") sequelize: Sequelize) {
    super(Admin, sequelize);
  }

  /** ADMIN_DISPLAY_READER: admin id → display name. */
  async getAdminDisplayRefs(adminIds: number[]): Promise<AdminDisplayRef[]> {
    const uniqueIds = [...new Set(adminIds)].filter((id) =>
      Number.isInteger(id),
    );
    if (!uniqueIds.length) return [];
    const rows = await this.findAll({
      where: { id: { [Op.in]: uniqueIds } } as any,
      attributes: ["id", "name"],
      limit: uniqueIds.length,
    } as any);
    return rows.map((row) => ({ adminId: row.id, name: row.name }));
  }

  async listPaginated(query: ListQueryDto): Promise<PaginatedResult<Admin>> {
    const q: ListQueryDto = { ...query, sortOrder: query.sortOrder ?? "ASC" };
    const options = buildListOptions<Admin>(q, {
      searchFields: ["name", "emailId"],
      defaultSortField: "id",
    });
    return this.findPaginated(q, options);
  }

  findActiveSuperAdmin(): Promise<Admin | null> {
    return this.findOne(
      { role: "super", isActive: true } as any,
      { order: [["id", "ASC"]] } as any,
    );
  }

  findActiveStaffByState(state: string): Promise<Admin | null> {
    return this.findOne(
      {
        role: "staff",
        isActive: true,
        state: { [Op.iLike]: state.trim() },
      } as any,
      { order: [["id", "ASC"]] } as any,
    );
  }

  async findActiveAdminIds(): Promise<number[]> {
    const rows = await this.findAll({ where: { isActive: true } } as any);
    return rows.map((r) => r.id);
  }

  findActiveStaff(): Promise<Admin[]> {
    return this.findAll({
      where: { role: "staff", isActive: true },
      order: [["id", "ASC"]],
    } as any);
  }

  async updateToursCompleted(
    id: number,
    toursCompleted: ToursCompleted,
  ): Promise<void> {
    await this.update({ id } as any, { toursCompleted } as any);
  }
}
