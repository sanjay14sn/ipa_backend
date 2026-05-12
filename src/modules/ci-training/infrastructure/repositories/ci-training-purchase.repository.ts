import { Inject, Injectable } from '@nestjs/common';
import { Op, Sequelize, Transaction } from '@sequelize/core';
import { BaseRepository } from '@shared/repository/base.repository';
import { CITrainingPurchase } from '../persistence/ci-training-purchase.model';

@Injectable()
export class CITrainingPurchaseRepository extends BaseRepository<
  CITrainingPurchase,
  number
> {
  constructor(@Inject('SEQUELIZE') s: Sequelize) {
    super(CITrainingPurchase, s);
  }

  listByInstructor(instructorId: number) {
    return this.findAll({
      where: { instructorId } as any,
      order: [['id', 'DESC']],
    } as any);
  }

  findByIdForUpdate(id: number, t: Transaction) {
    return this.findById(id, { lock: Transaction.LOCK.UPDATE, transaction: t });
  }

  findPendingOrPaidByInstructor(instructorId: number) {
    return this.findAll({
      where: {
        instructorId,
        status: { [Op.in]: ['PENDING', 'PAID'] },
      } as any,
      order: [['id', 'ASC']],
    } as any);
  }
}

