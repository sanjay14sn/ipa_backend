import { Inject, Injectable } from '@nestjs/common';
import { Op, Sequelize } from '@sequelize/core';
import { BaseRepository } from '@shared/repository/base.repository';
import { Program } from '../persistence/program.model';

@Injectable()
export class ProgramRepository extends BaseRepository<Program, number> {
  constructor(@Inject('SEQUELIZE') s: Sequelize) {
    super(Program, s);
  }

  async exists(id: number): Promise<boolean> {
    return (await this.findById(id)) != null;
  }

  async findByIds(ids: number[]): Promise<Program[]> {
    if (!ids.length) return [];
    return this.findAll({ where: { id: { [Op.in]: ids } } as any } as any);
  }
}
