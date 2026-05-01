import { Inject, Injectable } from '@nestjs/common';
import { Op, Sequelize } from '@sequelize/core';
import { BaseRepository } from '@shared/repository/base.repository';
import { CITrainingSession } from '../persistence/ci-training-session.model';

@Injectable()
export class CITrainingSessionRepository extends BaseRepository<
  CITrainingSession,
  number
> {
  constructor(@Inject('SEQUELIZE') s: Sequelize) {
    super(CITrainingSession, s);
  }

  findFutureSession(levelId: number, region: string, day: string) {
    return this.findOne(
      {
        trainingLevelId: levelId,
        region,
        sessionDate: { [Op.gte]: day },
        isActive: true,
      } as any,
      { order: [['sessionDate', 'ASC'], ['id', 'ASC']] } as any,
    );
  }

  findFutureSessionById(
    id: number,
    levelId: number,
    region: string,
    day: string,
  ) {
    return this.findOne({
      id,
      trainingLevelId: levelId,
      region,
      sessionDate: { [Op.gte]: day },
      isActive: true,
    } as any);
  }
}

