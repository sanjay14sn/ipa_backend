import { Inject, Injectable } from '@nestjs/common';
import { Sequelize } from '@sequelize/core';
import { BaseRepository } from '@shared/repository/base.repository';
import { ReceivableAction } from '../persistence/receivable-action.model';

@Injectable()
export class ReceivableActionRepository extends BaseRepository<
  ReceivableAction,
  number
> {
  constructor(@Inject('SEQUELIZE') sequelize: Sequelize) {
    super(ReceivableAction, sequelize);
  }

  async recordOnce(input: {
    planId: number;
    itemId?: number | null;
    actionType: string;
    actionKey: string;
    metadata?: Record<string, unknown> | null;
  }) {
    try {
      await this.create({
        planId: input.planId,
        itemId: input.itemId ?? null,
        actionType: input.actionType,
        actionKey: input.actionKey,
        metadata: input.metadata ?? null,
      } as any);
      return true;
    } catch (error: any) {
      if (error?.name === 'SequelizeUniqueConstraintError') {
        return false;
      }
      throw error;
    }
  }
}

