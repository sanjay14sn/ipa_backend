import { Inject, Injectable } from '@nestjs/common';
import { Sequelize } from '@sequelize/core';
import { BaseRepository } from '@shared/repository/base.repository';
import { InventoryBalance } from '../persistence/inventory-balance.model';
import { InventoryBalanceAggregate } from '../../domain/entities/inventory-balance.aggregate';
import { InventoryBalanceMapper } from '../mappers/inventory-balance.mapper';

@Injectable()
export class InventoryBalanceRepository
  extends BaseRepository<InventoryBalance, number>
{
  constructor(@Inject('SEQUELIZE') sequelize: Sequelize) {
    super(InventoryBalance, sequelize);
  }

  async createAggregate(
    balance: InventoryBalanceAggregate,
  ): Promise<InventoryBalanceAggregate> {
    const row = await super.create(
      InventoryBalanceMapper.toPersistence(balance) as any,
    );
    return InventoryBalanceMapper.toDomain(row);
  }

  async findByItemAndLocation(
    inventoryItemId: number,
    locationId: number,
  ): Promise<InventoryBalanceAggregate | null> {
    const row = await super.findOne({ inventoryItemId, locationId } as any);
    return row ? InventoryBalanceMapper.toDomain(row) : null;
  }

  async updateAggregate(
    balance: InventoryBalanceAggregate,
  ): Promise<InventoryBalanceAggregate> {
    const props = InventoryBalanceMapper.toPersistence(balance);
    await super.update({ id: props.id } as any, props as any);
    const updated = await super.findById(props.id!);
    return InventoryBalanceMapper.toDomain(updated!);
  }
}
