import { Inject, Injectable } from "@nestjs/common";
import { Op, Sequelize } from "@sequelize/core";
import { BaseRepository } from "@shared/repository/base.repository";
import { InventoryItem } from "../persistence/inventory-item.model";
import { InventoryItemAggregate } from "../../domain/entities/inventory-item.aggregate";
import { InventoryItemMapper } from "../mappers/inventory-item.mapper";

@Injectable()
export class InventoryItemRepository extends BaseRepository<
  InventoryItem,
  number
> {
  constructor(@Inject("SEQUELIZE") sequelize: Sequelize) {
    super(InventoryItem, sequelize);
  }

  async createAggregate(
    item: InventoryItemAggregate,
  ): Promise<InventoryItemAggregate> {
    const row = await super.create(
      InventoryItemMapper.toPersistence(item) as any,
    );
    return InventoryItemMapper.toDomain(row);
  }

  async findAggregateById(id: number): Promise<InventoryItemAggregate | null> {
    const row = await super.findById(id);
    return row ? InventoryItemMapper.toDomain(row) : null;
  }

  async findAllOrdered(): Promise<InventoryItem[]> {
    return this.findAll({ order: [["name", "ASC"]] } as any);
  }

  async findActiveItems(): Promise<InventoryItem[]> {
    return this.findAll({
      where: { isActive: true } as any,
      order: [["name", "ASC"]],
    } as any);
  }

  async findByIds(ids: number[]): Promise<InventoryItem[]> {
    if (!ids.length) return [];
    return this.findAll({
      where: { id: { [Op.in]: ids } } as any,
      order: [["name", "ASC"]],
    } as any);
  }

  async findActiveByIds(ids: number[]): Promise<InventoryItem[]> {
    if (!ids.length) return [];
    return this.findAll({
      where: { id: { [Op.in]: ids }, isActive: true } as any,
    } as any);
  }

  async findActiveByCategoryName(
    categoryName: string,
  ): Promise<InventoryItem[]> {
    return this.findAll({
      where: { isActive: true, category: categoryName } as any,
      attributes: ["id", "sku", "name", "unitPrice"],
      order: [["name", "ASC"]],
    } as any);
  }

  async findBySku(sku: string): Promise<InventoryItemAggregate | null> {
    const row = await super.findOne({ sku } as any);
    return row ? InventoryItemMapper.toDomain(row) : null;
  }

  async updateAggregate(
    item: InventoryItemAggregate,
  ): Promise<InventoryItemAggregate> {
    const props = InventoryItemMapper.toPersistence(item);
    await super.update({ id: props.id } as any, props as any);
    const updated = await super.findById(props.id!);
    return InventoryItemMapper.toDomain(updated!);
  }
}
