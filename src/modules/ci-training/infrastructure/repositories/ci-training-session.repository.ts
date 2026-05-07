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
        region: { [Op.iLike]: region },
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
      region: { [Op.iLike]: region },
      sessionDate: { [Op.gte]: day },
      isActive: true,
    } as any);
  }

  listSessions(filter: {
    region?: string;
    trainingLevelId?: number;
    fromDate?: string;
    toDate?: string;
  }) {
    const where: Record<string, unknown> = {};
    if (filter.region) where.region = { [Op.iLike]: filter.region };
    if (filter.trainingLevelId) where.trainingLevelId = filter.trainingLevelId;
    if (filter.fromDate || filter.toDate) {
      const range: Record<string, string> = {};
      if (filter.fromDate) range[Op.gte as unknown as string] = filter.fromDate;
      if (filter.toDate) range[Op.lte as unknown as string] = filter.toDate;
      where.sessionDate = range;
    }
    return this.findAll({
      where,
      order: [['sessionDate', 'DESC'], ['id', 'DESC']],
    } as any);
  }
}
