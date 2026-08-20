import { Inject, Injectable } from "@nestjs/common";
import { Op, Sequelize, Transaction } from "@sequelize/core";
import { BaseRepository } from "@shared/repository/base.repository";
import { ProgramRequest } from "../persistence/program-request.model";
import { ProgramRequestStatus } from "@shared/enums/domain.enums";
import { ProgramRequestProps } from "../../domain/entities/program-request.entity";
import { buildListOptions } from "@shared/pagination/filter.builder";
import {
  ListQueryDto,
  PaginatedResult,
} from "@shared/pagination/pagination.dto";

const franchiseInclude = {
  association: "franchise" as const,
  attributes: ["id", "name", "city", "state"],
  required: false,
};

const programInclude = {
  association: "program" as const,
  attributes: ["id", "name", "code"],
  required: false,
};

const franchiseeInclude = {
  association: "franchisee" as const,
  attributes: ["id", "name", "email", "phone"],
  required: false,
};

@Injectable()
export class ProgramRequestRepository extends BaseRepository<
  ProgramRequest,
  number
> {
  constructor(@Inject("SEQUELIZE") s: Sequelize) {
    super(ProgramRequest, s);
  }

  async findByIdWithIncludes(
    id: number,
    options?: { transaction?: Transaction },
  ): Promise<ProgramRequest | null> {
    return ProgramRequest.findByPk(id, {
      include: [franchiseInclude, programInclude, franchiseeInclude],
      ...(options?.transaction ? { transaction: options.transaction } : {}),
    } as any);
  }

  /** Franchise hard delete only: requests are workflow rows, not history. */
  async deleteAllForFranchise(
    franchiseId: string,
    transaction?: Transaction,
  ): Promise<number> {
    return this.destroy(
      { franchiseId } as any,
      this.getTransactionOptions(transaction),
    );
  }

  async findByFranchise(franchiseId: string): Promise<ProgramRequest[]> {
    return this.findAll({
      where: { franchiseId } as any,
      order: [["requestedAt", "DESC"]],
    } as any);
  }

  /**
   * Pending requests for a franchise that have no agreement yet — the agreement
   * switcher's "still waiting" list. Filters in SQL and eager-loads `program`
   * because the switcher labels each row with the program name.
   */
  async findPendingWithoutAgreementByFranchise(
    franchiseId: string,
  ): Promise<ProgramRequest[]> {
    return this.findAll({
      where: {
        franchiseId,
        status: ProgramRequestStatus.Pending,
        agreementId: null,
      } as any,
      include: [programInclude],
      order: [["requestedAt", "DESC"]],
    } as any);
  }

  async findByFranchisee(franchiseeId: number): Promise<ProgramRequest[]> {
    return this.findAll({
      where: { franchiseeId } as any,
      include: [franchiseInclude, programInclude, franchiseeInclude],
      order: [["requestedAt", "DESC"]],
    } as any);
  }

  async findAllForAdmin(params?: {
    status?: ProgramRequestStatus;
    franchiseId?: string;
  }): Promise<ProgramRequest[]> {
    const where: Record<string, unknown> = {};
    if (params?.status) {
      where["status"] = params.status;
    }
    if (params?.franchiseId) {
      where["franchiseId"] = params.franchiseId;
    }
    return this.findAll({
      where: where as any,
      include: [franchiseInclude, programInclude, franchiseeInclude],
      order: [["requestedAt", "DESC"]],
    } as any);
  }

  async findAllForAdminPaginated(
    query: ListQueryDto,
    allowedFranchiseIds?: string[],
  ): Promise<PaginatedResult<ProgramRequest>> {
    const extraWhere: Record<string, unknown> = {};
    if (query.status && query.status !== "all") {
      extraWhere["status"] = query.status;
    }
    if (query.franchiseId) {
      extraWhere["franchiseId"] = query.franchiseId;
    } else if (allowedFranchiseIds) {
      extraWhere["franchiseId"] = { [Op.in]: allowedFranchiseIds };
    }

    const options = buildListOptions<ProgramRequest>(query, {
      searchFields: ["franchiseId"],
      extraWhere,
      defaultSortField: "requestedAt",
    });

    return this.findPaginated(query, {
      ...options,
      include: [franchiseInclude, programInclude, franchiseeInclude],
    } as any);
  }

  async findByAgreementId(agreementId: number): Promise<ProgramRequest | null> {
    return this.findOne({ agreementId } as any);
  }

  async findByFranchiseAndProgram(
    franchiseId: string,
    programId: number,
  ): Promise<ProgramRequest | null> {
    return this.findOne({
      franchiseId,
      programId,
      // "Live" requests block duplicate submissions: Pending awaits admin,
      // Approved has a non-terminal agreement attached (the agreement itself
      // determines whether the program is currently active / valid / etc).
      status: {
        [Op.in]: [ProgramRequestStatus.Pending, ProgramRequestStatus.Approved],
      },
    } as any);
  }

  async save(
    data: Partial<ProgramRequestProps>,
    options?: { transaction?: Transaction },
  ): Promise<ProgramRequest> {
    // id === 0 means "new entity not yet persisted" (sentinel from ProgramRequestEntity.create())
    // Strip id so the DB auto-generates it; never pass id=0 to Sequelize's create.
    if (!data.id) {
      const { id: _id, ...rest } = data;
      return this.create(rest as any, options as any);
    }
    await this.update({ id: data.id } as any, data as any, options as any);
    const updated = await this.findByIdWithIncludes(data.id, options);
    if (!updated)
      throw new Error(`ProgramRequest ${data.id} not found after update`);
    return updated;
  }
}
