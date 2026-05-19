import { Inject, Injectable } from '@nestjs/common';
import { Op, Sequelize } from '@sequelize/core';
import { BaseRepository } from '@shared/repository/base.repository';
import { ProgramRequest } from '../persistence/program-request.model';
import { ProgramRequestStatus } from '@shared/enums/domain.enums';
import { ProgramRequestProps } from '../../domain/entities/program-request.entity';
import { buildListOptions } from '@shared/pagination/filter.builder';
import { ListQueryDto, PaginatedResult } from '@shared/pagination/pagination.dto';

const franchiseInclude = {
  association: 'franchise' as const,
  attributes: ['id', 'name', 'city', 'state'],
  required: false,
};

const programInclude = {
  association: 'program' as const,
  attributes: ['id', 'name', 'code'],
  required: false,
};

const franchiseeInclude = {
  association: 'franchisee' as const,
  attributes: ['id', 'name', 'email', 'phone'],
  required: false,
};

const PENDING_STATUSES = [
  ProgramRequestStatus.Requested,
  ProgramRequestStatus.TermsSet,
  ProgramRequestStatus.PendingSignature,
];

@Injectable()
export class ProgramRequestRepository extends BaseRepository<ProgramRequest, number> {
  constructor(@Inject('SEQUELIZE') s: Sequelize) {
    super(ProgramRequest, s);
  }

  async findByIdWithIncludes(id: number): Promise<ProgramRequest | null> {
    return ProgramRequest.findByPk(id, {
      include: [franchiseInclude, programInclude, franchiseeInclude],
    } as any);
  }

  async findByFranchise(franchiseId: string): Promise<ProgramRequest[]> {
    return this.findAll({
      where: { franchiseId } as any,
      order: [['requestedAt', 'DESC']],
    } as any);
  }

  async findByFranchisee(franchiseeId: number): Promise<ProgramRequest[]> {
    return this.findAll({
      where: { franchiseeId } as any,
      include: [franchiseInclude, programInclude, franchiseeInclude],
      order: [['requestedAt', 'DESC']],
    } as any);
  }

  async findPendingForAdmin(): Promise<ProgramRequest[]> {
    return this.findAll({
      where: {
        status: { [Op.in]: PENDING_STATUSES },
      } as any,
      include: [franchiseInclude, programInclude, franchiseeInclude],
      order: [['requestedAt', 'DESC']],
    } as any);
  }

  async findAllForAdmin(params?: {
    status?: ProgramRequestStatus;
    franchiseId?: string;
  }): Promise<ProgramRequest[]> {
    const where: Record<string, unknown> = {};
    if (params?.status) {
      where['status'] = params.status;
    }
    if (params?.franchiseId) {
      where['franchiseId'] = params.franchiseId;
    }
    return this.findAll({
      where: where as any,
      include: [franchiseInclude, programInclude, franchiseeInclude],
      order: [['requestedAt', 'DESC']],
    } as any);
  }

  async findAllForAdminPaginated(
    query: ListQueryDto,
    allowedFranchiseIds?: string[],
  ): Promise<PaginatedResult<ProgramRequest>> {
    const extraWhere: Record<string, unknown> = {};
    if (query.status && query.status !== 'all') {
      extraWhere['status'] = query.status;
    }
    if (query.franchiseId) {
      extraWhere['franchiseId'] = query.franchiseId;
    } else if (allowedFranchiseIds) {
      extraWhere['franchiseId'] = { [Op.in]: allowedFranchiseIds };
    }

    const options = buildListOptions<ProgramRequest>(query, {
      searchFields: ['franchiseId'],
      extraWhere,
      defaultSortField: 'requestedAt',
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
      status: { [Op.in]: [ProgramRequestStatus.Requested, ProgramRequestStatus.TermsSet, ProgramRequestStatus.PendingSignature, ProgramRequestStatus.Active] },
    } as any);
  }

  async save(data: Partial<ProgramRequestProps>): Promise<ProgramRequest> {
    if (!data.id) {
      return this.create(data as any);
    }
    await this.update({ id: data.id } as any, data as any);
    const updated = await this.findByIdWithIncludes(data.id);
    if (!updated) throw new Error(`ProgramRequest ${data.id} not found after update`);
    return updated;
  }
}
