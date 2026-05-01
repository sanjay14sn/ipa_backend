import { Inject, Injectable } from '@nestjs/common';
import { Sequelize, Transaction } from '@sequelize/core';
import { BaseRepository } from '../../../../shared-kernel/repository/base.repository';
import { CITrainingFee } from '../persistence/ci-training-fee.model';

@Injectable()
export class CITrainingFeeRepository extends BaseRepository<
  CITrainingFee,
  number
> {
  constructor(@Inject('SEQUELIZE') s: Sequelize) {
    super(CITrainingFee, s);
  }

  async bulkCreateFees(
    rows: Parameters<typeof CITrainingFee.bulkCreate>[0],
    t?: Transaction,
  ): Promise<CITrainingFee[]> {
    return CITrainingFee.bulkCreate(rows as any, { transaction: t });
  }
}
