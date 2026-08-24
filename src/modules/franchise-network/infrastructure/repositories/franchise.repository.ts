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

/**
 * Id restriction resolved from another context (e.g. contracting's
 * program/active-agreement filters). `includeIds` wins over `excludeIds`;
 * callers must short-circuit an empty `includeIds` before reaching the repo.
 */
export interface FranchiseIdScope {
  includeIds?: string[];
  excludeIds?: string[];
}

export interface FranchiseSummary {
  id: string;
  name: string;
}

export interface FranchiseStatusSummary extends FranchiseSummary {
  status: FranchiseStatus;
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

  /** Any-status name lookup (admin back-fill wizard pre-check). */
  async findByName(
    name: string,
    options?: { transaction?: Transaction },
  ): Promise<Franchise | null> {
    return this.findOne({ name } as any, options as any);
  }

  /**
   * Name-uniqueness oracle for public applications: only non-Rejected
   * franchises hold a name (backed by the partial unique index
   * `franchise_name_active_unique ... WHERE status != 'Rejected'`), so a
   * rejected applicant's burned name can be re-used on reapplication.
   */
  async findByNameExcludingRejected(name: string): Promise<Franchise | null> {
    return this.findOne({
      name,
      status: { [Op.ne]: FranchiseStatus.Rejected },
    } as any);
  }

  /**
   * How many of the franchisee's franchises are NOT Rejected. Zero means every
   * application of theirs was rejected — the identity is eligible for
   * reactivation on a fresh public application.
   */
  async countNonRejectedForFranchisee(franchiseeId: number): Promise<number> {
    const count = await (this.model as typeof Franchise).count({
      where: {
        franchiseeId,
        status: { [Op.ne]: FranchiseStatus.Rejected },
      } as any,
    } as any);
    return Number(count);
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
   * Every franchise owned by the franchisee (any review status), slimmed for
   * the portal's franchise switcher. Newest first — mirrors the GET /franchise
   * default ordering. The limit matches the global list cap; no franchisee
   * comes anywhere near it.
   */
  async findAllForFranchiseeAsStatusSummary(
    franchiseeId: number,
  ): Promise<FranchiseStatusSummary[]> {
    const rows = await this.findAll({
      where: { franchiseeId } as any,
      attributes: ["id", "name", "status"],
      order: [["createdAt", "DESC"]],
      limit: 100,
    } as any);
    return rows.map((r) => ({ id: r.id, name: r.name, status: r.status }));
  }

  /**
   * First approved franchise for the franchisee. Operational status is now
   * derived from agreements (no stored Active state), so login resolves to the
   * franchisee's approved franchise; the portal then derives whether it is
   * operational from its valid-agreement count.
   */
  async findFirstApprovedForFranchisee(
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
    idScope?: FranchiseIdScope,
  ): Omit<FindOptions<Franchise>, "limit" | "offset"> {
    const staticWhere: Record<string, unknown> = {
      status: this.buildScopedStatusFilter(query.status, allowedStatuses),
      ...extraWhere,
    };

    if (query.type != null && query.type !== "") {
      staticWhere.type = query.type;
    }

    if (idScope?.includeIds) {
      staticWhere.id = { [Op.in]: idScope.includeIds };
    } else if (idScope?.excludeIds && idScope.excludeIds.length > 0) {
      // Empty guard is load-bearing: NOT IN (NULL) silently matches zero rows.
      staticWhere.id = { [Op.notIn]: idScope.excludeIds };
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
    idScope?: FranchiseIdScope,
  ): Promise<PaginatedResult<Franchise>> {
    return this.findPaginated(
      query,
      this.buildAdminScopedOptions(
        query,
        ADMIN_VISIBLE_STATUSES,
        {
          hiddenFromAdminList: false,
          ...extraWhere,
        },
        idScope,
      ),
    );
  }

  /**
   * Every admin-visible franchise matching the same filters as
   * {@link findAdminVisiblePaginated} — CSV export needs the full result set,
   * and `findPaginated` clamps to MAX_PAGE_LIMIT even for internal callers.
   * The ceiling only bounds a runaway query; it sits far above any real-world
   * franchise count.
   */
  async findAdminVisibleAll(
    query: ListQueryDto,
    extraWhere: Record<string, unknown> = {},
    idScope?: FranchiseIdScope,
  ): Promise<Franchise[]> {
    return this.findAll({
      ...this.buildAdminScopedOptions(
        query,
        ADMIN_VISIBLE_STATUSES,
        {
          hiddenFromAdminList: false,
          ...extraWhere,
        },
        idScope,
      ),
      limit: 10_000,
    });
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
