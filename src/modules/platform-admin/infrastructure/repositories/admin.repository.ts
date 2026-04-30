import { Inject, Injectable } from '@nestjs/common';
import { Sequelize } from '@sequelize/core';
import { BaseRepository } from '@shared/repository/base.repository';
import { Admin } from '../persistence/admin.model';

@Injectable()
export class AdminRepository extends BaseRepository<Admin, number> {
  constructor(@Inject('SEQUELIZE') sequelize: Sequelize) {
    super(Admin, sequelize);
  }
}
