import { Inject, Injectable } from '@nestjs/common';
import { Op, Sequelize } from '@sequelize/core';
import { BaseRepository } from '@shared/repository/base.repository';
import { CITrainingLevel } from '../persistence/ci-training-level.model';

@Injectable()
export class CITrainingLevelRepository extends BaseRepository<
  CITrainingLevel,
  number
> {
  constructor(@Inject('SEQUELIZE') s: Sequelize) {
    super(CITrainingLevel, s);
  }

  async exists(id: number): Promise<boolean> {
    return (await this.findById(id)) != null;
  }

  async findDuplicateCode(
    programId: number,
    code: string,
    excludeId?: number,
  ): Promise<CITrainingLevel | null> {
    const where: Record<string, unknown> = { programId, code };
    if (excludeId != null) {
      (where as any).id = { [Op.ne]: excludeId };
    }
    return this.findOne(where as any);
  }

  async findDuplicateDisplayOrder(
    programId: number,
    displayOrder: number,
    excludeId?: number,
  ): Promise<CITrainingLevel | null> {
    const where: Record<string, unknown> = { programId, displayOrder };
    if (excludeId != null) {
      (where as any).id = { [Op.ne]: excludeId };
    }
    return this.findOne(where as any);
  }
}
