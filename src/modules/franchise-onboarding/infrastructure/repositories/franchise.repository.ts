import { Inject, Injectable } from "@nestjs/common";
import { Op, Sequelize } from "@sequelize/core";
import { BaseRepository } from "@shared/repository/base.repository";
import { Franchise } from "@franchise-network/infrastructure/persistence/franchise.model";
import { FranchiseStatus } from "@shared/enums/domain.enums";
import {
  ListQueryDto,
  PaginatedResult,
} from "@shared/pagination/pagination.dto";
import { buildListOptions } from "@shared/pagination/filter.builder";

export interface FranchiseSummary {
  id: string;
  name: string;
}

/** Franchise persistence â€” same table, separate Nest provider token. */
@Injectable()
export class FranchiseRepository extends BaseRepository<Franchise, string> {
  constructor(@Inject("SEQUELIZE") s: Sequelize) {
    super(Franchise, s);
  }

  async findByIds(ids: string[]): Promise<Franchise[]> {
    if (!ids.length) return [];
    return this.findAll({ where: { id: { [Op.in]: ids } } as any } as any);
  }

  async findAllForFranchisee(franchiseeId: number): Promise<Franchise[]> {
    return this.findAll({ where: { franchiseeId } as any } as any);
  }

  /**
   * First approved franchise for the franchisee. Operational status is derived
   * from agreements now (no stored Active state), so this resolves to the
   * franchisee's approved franchise.
   */
  async findFirstActiveOrApprovedForFranchisee(
    franchiseeId: number,
  ): Promise<Franchise | null> {
    const rows = await this.findAllForFranchisee(franchiseeId);
    return rows.find((f) => f.status === FranchiseStatus.Approved) ?? null;
  }

  async findByIdAndFranchisee(
    franchiseId: string,
    franchiseeId: number,
  ): Promise<Franchise | null> {
    return this.findOne({ id: franchiseId, franchiseeId } as any);
  }

  async findOtherActiveOrApprovedForFranchisee(
    franchiseeId: number,
    excludeFranchiseId: string,
  ): Promise<Franchise[]> {
    return this.findAll({
      where: {
        franchiseeId,
        id: { [Op.ne]: excludeFranchiseId },
        status: FranchiseStatus.Approved,
      } as any,
    } as any);
  }

  async findByIdsAsSummary(ids: string[]): Promise<FranchiseSummary[]> {
    const rows = await this.findByIds(ids);
    return rows.map((r) => ({ id: r.id, name: r.name }));
  }

  async findPendingPaginated(
    query: ListQueryDto,
  ): Promise<PaginatedResult<Franchise>> {
    const options = buildListOptions<Franchise>(query, {
      staticWhere: { status: FranchiseStatus.Pending },
      searchFields: ["name", "city", "state"],
      defaultSortField: "createdAt",
    });
    return this.findPaginated(query, options);
  }

  async findAllPaginated(
    query: ListQueryDto,
    extraWhere: Record<string, unknown> = {},
  ): Promise<PaginatedResult<Franchise>> {
    const options = buildListOptions<Franchise>(query, {
      searchFields: ["name", "city", "state"],
      extraWhere,
      defaultSortField: "createdAt",
    });
    return this.findPaginated(query, options);
  }

  async findByFranchiseeIdPaginated(
    franchiseeId: number,
    query: ListQueryDto,
  ): Promise<PaginatedResult<Franchise>> {
    const options = buildListOptions<Franchise>(query, {
      staticWhere: { franchiseeId },
      searchFields: ["name", "city", "state"],
      defaultSortField: "createdAt",
    });
    return this.findPaginated(query, options);
  }
}
