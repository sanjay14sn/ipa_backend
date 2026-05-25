import { Inject, Injectable } from "@nestjs/common";
import { Op, Sequelize, Transaction } from "@sequelize/core";
import { BaseRepository } from "@shared/repository/base.repository";
import { InventoryBalance } from "../persistence/inventory-balance.model";
import { InventoryBalanceAggregate } from "../../domain/entities/inventory-balance.aggregate";
import { InventoryBalanceMapper } from "../mappers/inventory-balance.mapper";

@Injectable()
export class InventoryBalanceRepository extends BaseRepository<
  InventoryBalance,
  number
> {
  constructor(@Inject("SEQUELIZE") sequelize: Sequelize) {
    super(InventoryBalance, sequelize);
  }

  async createAggregate(
    balance: InventoryBalanceAggregate,
    options?: { transaction?: Transaction },
  ): Promise<InventoryBalanceAggregate> {
    const row = await super.create(
      InventoryBalanceMapper.toPersistence(balance) as any,
      options,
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

  async findByItemAndLocationForUpdate(
    inventoryItemId: number,
    locationId: number,
    t: Transaction,
  ): Promise<InventoryBalanceAggregate | null> {
    const row = await super.findOne({ inventoryItemId, locationId } as any, {
      lock: Transaction.LOCK.UPDATE,
      transaction: t,
    });
    return row ? InventoryBalanceMapper.toDomain(row) : null;
  }

  async findByItemIds(
    itemIds: number[],
    locationId = 1,
  ): Promise<InventoryBalance[]> {
    if (!itemIds.length) return [];
    return this.findAll({
      where: { inventoryItemId: { [Op.in]: itemIds }, locationId } as any,
    } as any);
  }

  async deleteByItemId(
    inventoryItemId: number,
    options?: { transaction?: Transaction },
  ): Promise<void> {
    await this.destroy({ inventoryItemId } as any, options);
  }

  async updateAggregate(
    balance: InventoryBalanceAggregate,
    options?: { transaction?: Transaction },
  ): Promise<InventoryBalanceAggregate> {
    const props = InventoryBalanceMapper.toPersistence(balance);
    await super.update({ id: props.id } as any, props as any, options);
    const updated = await super.findById(props.id!, options);
    return InventoryBalanceMapper.toDomain(updated!);
  }
}
