import { Inject, Injectable } from '@nestjs/common';
import { Op, Sequelize } from '@sequelize/core';
import { BaseRepository } from '@shared/repository/base.repository';
import { Stream } from '../persistence/stream.model';

@Injectable()
export class StreamRepository extends BaseRepository<Stream, number> {
  constructor(@Inject('SEQUELIZE') s: Sequelize) {
    super(Stream, s);
  }

  async findAllForProgram(programId: number): Promise<Stream[]> {
    return this.findAll({
      where: { programId } as any,
      order: [
        ['displayOrder', 'ASC'],
        ['id', 'ASC'],
      ],
    } as any);
  }

  async findByIds(ids: number[]): Promise<Stream[]> {
    if (!ids.length) return [];
    return this.findAll({
      where: { id: { [Op.in]: ids } } as any,
      order: [
        ['displayOrder', 'ASC'],
        ['id', 'ASC'],
      ],
    } as any);
  }

  async exists(id: number): Promise<boolean> {
    return (await this.findById(id)) != null;
  }

  async findIdsByProgramId(programId: number): Promise<number[]> {
    const rows = await this.findAll({
      where: { programId } as any,
      attributes: ['id'],
    } as any);
    return rows.map((r) => r.id);
  }
}

