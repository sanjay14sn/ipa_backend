import { Inject, Injectable } from '@nestjs/common';
import { Sequelize, Transaction } from '@sequelize/core';
import { BaseRepository } from '../../../../shared-kernel/repository/base.repository';
import { CITraining } from '../persistence/ci-training.model';

@Injectable()
export class CITrainingRepository extends BaseRepository<CITraining, number> {
  constructor(@Inject('SEQUELIZE') s: Sequelize) {
    super(CITraining, s);
  }

  async bulkCreateRows(
    rows: Parameters<typeof CITraining.bulkCreate>[0],
    t?: Transaction,
  ): Promise<CITraining[]> {
    return CITraining.bulkCreate(rows as any, { transaction: t });
  }

  /** Clears isActive for all trainings of an instructor; optionally activates one row. */
  async setActiveTrainingForInstructor(
    instructorId: number,
    activeTrainingId: number | null,
    t?: Transaction,
  ): Promise<void> {
    await CITraining.update(
      { isActive: false } as any,
      { where: { instructorId } as any, transaction: t },
    );
    if (activeTrainingId != null) {
      await CITraining.update(
        { isActive: true } as any,
        { where: { id: activeTrainingId } as any, transaction: t },
      );
    }
  }
}
