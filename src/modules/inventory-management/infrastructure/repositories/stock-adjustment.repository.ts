import { Inject, Injectable } from "@nestjs/common";
import { Op, Sequelize, Transaction } from "@sequelize/core";
import { BaseRepository } from "@shared/repository/base.repository";
import { StockAdjustment } from "../persistence/stock-adjustment.model";
import { StockAdjustmentAggregate } from "../../domain/entities/stock-adjustment.aggregate";
import { StockAdjustmentMapper } from "../mappers/stock-adjustment.mapper";

@Injectable()
export class StockAdjustmentRepository extends BaseRepository<
  StockAdjustment,
  number
> {
  constructor(@Inject("SEQUELIZE") sequelize: Sequelize) {
    super(StockAdjustment, sequelize);
  }

  async createAggregate(
    adjustment: StockAdjustmentAggregate,
    options?: { transaction?: Transaction },
  ): Promise<StockAdjustmentAggregate> {
    const row = await super.create(
      StockAdjustmentMapper.toPersistence(adjustment) as any,
      options,
    );
    return StockAdjustmentMapper.toDomain(row);
  }

  async findByInventoryItemId(
    inventoryItemId: number,
    options?: { limit?: number },
  ): Promise<StockAdjustmentAggregate[]> {
    const rows = await this.findAll({
      where: { inventoryItemId } as any,
      order: [["createdAt", "DESC"]],
      limit: options?.limit,
    } as any);
    return rows.map((r) => StockAdjustmentMapper.toDomain(r));
  }

  async findByInventoryItemIds(
    inventoryItemIds: number[],
  ): Promise<StockAdjustmentAggregate[]> {
    if (!inventoryItemIds.length) return [];
    const rows = await this.findAll({
      where: { inventoryItemId: { [Op.in]: inventoryItemIds } } as any,
      order: [["createdAt", "DESC"]],
    } as any);
    return rows.map((r) => StockAdjustmentMapper.toDomain(r));
  }
}
