import { Inject, Injectable } from '@nestjs/common';
import { Op, Sequelize } from '@sequelize/core';
import { BaseRepository } from '@shared/repository/base.repository';
import { Admin } from '../persistence/admin.model';

@Injectable()
export class AdminRepository extends BaseRepository<Admin, number> {
  constructor(@Inject('SEQUELIZE') sequelize: Sequelize) {
    super(Admin, sequelize);
  }

  findActiveSuperAdmin(): Promise<Admin | null> {
    return this.findOne(
      { role: 'super', isActive: true } as any,
      { order: [['id', 'ASC']] } as any,
    );
  }

  findActiveStaffByState(state: string): Promise<Admin | null> {
    return this.findOne(
      {
        role: 'staff',
        isActive: true,
        state: { [Op.iLike]: state.trim() },
      } as any,
      { order: [['id', 'ASC']] } as any,
    );
  }
}
