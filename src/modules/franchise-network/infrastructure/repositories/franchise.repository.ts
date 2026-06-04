import { Inject, Injectable } from "@nestjs/common";
import { Op, Sequelize, FindOptions, Transaction } from "@sequelize/core";
import { BaseRepository } from "@shared/repository/base.repository";
import { Franchise } from "../persistence/franchise.model";
import { FranchiseStatus } from "@shared/enums/domain.enums";
import {
  ListQueryDto,
  PaginatedResult,
} from "@shared/pagination/pagination.dto";
import { buildListOptions } from "@shared/pagination/filter.builder";

// Operational states (Active/Suspended/Inactive) no longer exist as stored
// franchise status — they are derived from agreements. Admin-visible
// franchises are simply the approved ones (post-application). Their
// operational standing is surfaced separately as the valid-agreement count.
const ADMIN_VISIBLE_STATUSES = [FranchiseStatus.Approved] as const;

const APPLICATION_STATUSES = [
  FranchiseStatus.Pending,
  FranchiseStatus.Rejected,
] as const;

export interface FranchiseSummary {
  id: string;
  name: string;
}

@Injectable()
export class FranchiseRepository extends BaseRepository<Franchise, string> {
  constructor(@Inject("SEQUELIZE") s: Sequelize) {
    super(Franchise, s);
  }

  async findByIdForUpdate(
    id: string,
    t: Transaction,
  ): Promise<Franchise | null> {
    return this.findById(id, { lock: Transaction.LOCK.UPDATE, transaction: t });
  }

  async findByIds(ids: string[]): Promise<Franchise[]> {
    if (!ids.length) return [];
    return this.findAll({ where: { id: { [Op.in]: ids } } as any } as any);
  }

  async findByNames(names: string[]): Promise<Franchise[]> {
    if (!names.length) return [];
    return this.findAll({
      where: { name: { [Op.in]: names } } as any,
      attributes: ["id", "name"],
    } as any);
  }

  async findByAssignedAdmin(adminId: number): Promise<Franchise[]> {
    return this.findAll({
      where: { assignedAdminId: adminId } as any,
      attributes: ["id"],
      order: [["id", "ASC"]],
    } as any);
  }

  async findByIdAndAdmin(
    franchiseId: string,
    adminId: number,
  ): Promise<Franchise | null> {
    return this.findOne({ id: franchiseId, assignedAdminId: adminId } as any);
  }

  async findAllForFranchisee(franchiseeId: number): Promise<Franchise[]> {
    return this.findAll({ where: { franchiseeId } as any } as any);
  }

  /**
   * First approved franchise for the franchisee. Operational status is now
   * derived from agreements (no stored Active state), so login resolves to the
   * franchisee's approved franchise; the portal then derives whether it is
   * operational from its valid-agreement count.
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

  private buildScopedStatusFilter(
    requestedStatus: string | undefined,
    allowedStatuses: readonly FranchiseStatus[],
  ) {
    return allowedStatuses.includes(requestedStatus as FranchiseStatus)
      ? (requestedStatus as FranchiseStatus)
      : { [Op.in]: [...allowedStatuses] };
  }

  private buildAdminScopedOptions(
    query: ListQueryDto,
    allowedStatuses: readonly FranchiseStatus[],
    extraWhere: Record<string, unknown> = {},
  ): Omit<FindOptions<Franchise>, "limit" | "offset"> {
    const staticWhere: Record<string, unknown> = {
      status: this.buildScopedStatusFilter(query.status, allowedStatuses),
      ...extraWhere,
    };

    if (query.type != null && query.type !== "") {
      staticWhere.type = query.type;
    }

    const options = buildListOptions<Franchise>(query, {
      staticWhere,
      searchFields: ["name", "city", "state"],
      defaultSortField: "createdAt",
    });

    return { ...options } as Omit<FindOptions<Franchise>, "limit" | "offset">;
  }

  async findApplicationsPaginated(
    query: ListQueryDto,
    extraWhere: Record<string, unknown> = {},
  ): Promise<PaginatedResult<Franchise>> {
    return this.findPaginated(
      query,
      this.buildAdminScopedOptions(query, APPLICATION_STATUSES, extraWhere),
    );
  }

  async findAdminVisiblePaginated(
    query: ListQueryDto,
    extraWhere: Record<string, unknown> = {},
  ): Promise<PaginatedResult<Franchise>> {
    return this.findPaginated(
      query,
      this.buildAdminScopedOptions(query, ADMIN_VISIBLE_STATUSES, extraWhere),
    );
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
