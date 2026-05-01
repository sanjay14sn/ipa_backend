import { Inject, Injectable } from '@nestjs/common';
import { Sequelize } from '@sequelize/core';
import { BaseRepository } from '../../../../shared-kernel/repository/base.repository';
import { CILevelGraduation } from '../persistence/ci-level-graduation.model';

@Injectable()
export class CILevelGraduationRepository extends BaseRepository<
  CILevelGraduation,
  number
> {
  constructor(@Inject('SEQUELIZE') s: Sequelize) {
    super(CILevelGraduation, s);
  }
}
