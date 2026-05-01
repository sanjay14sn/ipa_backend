import { Inject, Injectable } from '@nestjs/common';
import { Op, Sequelize } from '@sequelize/core';
import { BaseRepository } from '@shared/repository/base.repository';
import { ListQueryDto, PaginatedResult } from '@shared/pagination/pagination.dto';
import { FranchiseePayment } from '../persistence/franchisee-payment.model';
import {
  PaymentRecordStatus,
  PaymentType,
} from '@shared/enums/domain.enums';
import { FranchiseePaymentProps } from '../../domain/entities/franchisee-payment.entity';
import { Franchisee } from '@partner-identity/infrastructure/persistence/franchisee.model';
import { Franchise } from '@franchise-network/infrastructure/persistence/franchise.model';

type CreateInput = Omit<FranchiseePaymentProps, 'id' | 'razorpayPaymentId' | 'paidAt'> & {
  razorpayOrderId: string;
  razorpayPaymentId?: string | null;
  paidAt?: Date | null;
};

@Injectable()
export class FranchiseePaymentRepository extends BaseRepository<
  FranchiseePayment,
  number
> {
  constructor(@Inject('SEQUELIZE') s: Sequelize) {
    super(FranchiseePayment, s);
  }

  async create(data: CreateInput): Promise<FranchiseePayment> {
    return super.create(data as any);
  }

  async updateById(id: number, patch: Partial<FranchiseePaymentProps>): Promise<void> {
    await super.update({ id } as any, patch as any);
  }

  async findOneByRazorpayOrderId(razorpayOrderId: string): Promise<FranchiseePayment | null> {
    return this.findOne({ razorpayOrderId } as any);
  }

  async findCompletedFeesForAgreementResolution(
    franchiseId: string,
    types: PaymentType[],
  ): Promise<FranchiseePayment[]> {
    return this.findAll({
      where: {
        franchiseId,
        status: PaymentRecordStatus.Completed,
        type: { [Op.in]: types },
      } as any,
      order: [['paidAt', 'DESC']],
    } as any);
  }

  async findAdminPaymentsPaginated(
    query: ListQueryDto,
    franchiseIds?: string[],
  ): Promise<PaginatedResult<FranchiseePayment>> {
    const page = query.page ?? 1;
    const limit = query.limit ?? 20;
    const offset = (page - 1) * limit;

    const where: Record<string | symbol, unknown> = {};
    if (franchiseIds) {
      if (franchiseIds.length === 0) {
        return { rows: [], total: 0, page, limit };
      }
      where.franchiseId = { [Op.in]: franchiseIds };
    }
    if (query.franchiseId?.trim()) {
      if (franchiseIds && !franchiseIds.includes(query.franchiseId.trim())) {
        return { rows: [], total: 0, page, limit };
      }
      where.franchiseId = query.franchiseId.trim();
    }

    const normalizedStatus = query.status?.trim().toLowerCase();
    if (normalizedStatus) {
      const statusMap: Record<string, PaymentRecordStatus> = {
        pending: PaymentRecordStatus.Pending,
        completed: PaymentRecordStatus.Completed,
        failed: PaymentRecordStatus.Failed,
        refunded: PaymentRecordStatus.Refunded,
      };
      if (statusMap[normalizedStatus]) {
        where.status = statusMap[normalizedStatus];
      }
    }

    const normalizedType = query.type?.trim().toLowerCase();
    if (normalizedType) {
      const typeMap: Record<string, PaymentType> = {
        franchise_fee: PaymentType.FRANCHISE_FEE,
        program_fee: PaymentType.PROGRAM_FEE,
        order_payment: PaymentType.ORDER_PAYMENT,
        ci_training_fee: PaymentType.CI_TRAINING_FEE,
        subscription: PaymentType.SUBSCRIPTION,
        renewal_fee: PaymentType.RENEWAL_FEE,
      };
      if (typeMap[normalizedType]) {
        where.type = typeMap[normalizedType];
      }
    }

    const search = query.search?.trim();
    if (search) {
      where[Op.or] = [
        { razorpayOrderId: { [Op.iLike]: `%${search}%` } },
        { razorpayPaymentId: { [Op.iLike]: `%${search}%` } },
        { type: { [Op.iLike]: `%${search}%` } },
      ];
    }

    const allowedSortFields = new Set(['createdAt', 'amount', 'status', 'type']);
    const sortField = allowedSortFields.has(query.sortBy ?? '')
      ? (query.sortBy as string)
      : 'createdAt';
    const sortOrder = query.sortOrder === 'ASC' ? 'ASC' : 'DESC';

    const { count, rows } = await FranchiseePayment.findAndCountAll({
      where: Object.keys(where).length > 0 ? (where as any) : undefined,
      include: [
        {
          model: Franchisee,
          as: 'franchisee',
          attributes: ['id', 'name', 'email', 'phone'],
          required: false,
        },
        {
          model: Franchise,
          as: 'franchise',
          attributes: ['id', 'name'],
          required: false,
        },
      ],
      order: [[sortField, sortOrder]],
      limit,
      offset,
      distinct: true,
    } as any);

    return { rows, total: count, page, limit };
  }

  async findLatestCompletedFeePaymentId(franchiseId: string): Promise<number | null> {
    const row = await this.findOne(
      {
        franchiseId,
        status: PaymentRecordStatus.Completed,
        type: {
          [Op.in]: [
            PaymentType.FRANCHISE_FEE,
            PaymentType.PROGRAM_FEE,
            PaymentType.RENEWAL_FEE,
          ],
        },
      } as any,
      { order: [['paidAt', 'DESC']] } as any,
    );
    return row?.id ?? null;
  }
}
