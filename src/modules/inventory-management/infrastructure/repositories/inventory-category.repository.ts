import { Inject, Injectable } from '@nestjs/common';
import { Op, Sequelize } from '@sequelize/core';
import { BaseRepository } from '@shared/repository/base.repository';
import { InventoryCategoryRecord } from '../persistence/inventory-category.model';

@Injectable()
export class InventoryCategoryRepository extends BaseRepository<InventoryCategoryRecord, number> {
  constructor(@Inject('SEQUELIZE') s: Sequelize) {
    super(InventoryCategoryRecord, s);
  }

  async findByIds(ids: number[]): Promise<InventoryCategoryRecord[]> {
    if (!ids.length) return [];
    return this.findAll({ where: { id: { [Op.in]: ids } } as any } as any);
  }
}
