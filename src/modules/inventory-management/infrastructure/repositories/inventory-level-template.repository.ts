import { Inject, Injectable } from "@nestjs/common";
import { Op, Sequelize, Transaction } from "@sequelize/core";
import { BaseRepository } from "@shared/repository/base.repository";
import { InventoryLevelTemplate } from "../persistence/inventory-level-template.model";

@Injectable()
export class InventoryLevelTemplateRepository extends BaseRepository<
  InventoryLevelTemplate,
  number
> {
  constructor(@Inject("SEQUELIZE") s: Sequelize) {
    super(InventoryLevelTemplate, s);
  }

  async findByLevelId(levelId: number): Promise<InventoryLevelTemplate[]> {
    return this.findAll({
      where: { levelId } as any,
      order: [["inventoryItemId", "ASC"]],
    } as any);
  }

  async findByLevelIds(levelIds: number[]): Promise<InventoryLevelTemplate[]> {
    if (!levelIds.length) return [];
    return this.findAll({
      where: { levelId: { [Op.in]: levelIds } } as any,
    } as any);
  }

  async findByLevelIdAndItemId(
    levelId: number,
    inventoryItemId: number,
  ): Promise<InventoryLevelTemplate | null> {
    return this.findOne({ levelId, inventoryItemId } as any);
  }

  async createTemplate(
    levelId: number,
    inventoryItemId: number,
    defaultQuantity: number,
  ): Promise<InventoryLevelTemplate> {
    return this.create({ levelId, inventoryItemId, defaultQuantity } as any);
  }

  async deleteByLevelAndItem(
    levelId: number,
    inventoryItemId: number,
  ): Promise<void> {
    await this.destroy({ levelId, inventoryItemId } as any);
  }

  async findByLevelIdsWithItem(
    levelIds: number[],
  ): Promise<InventoryLevelTemplate[]> {
    if (!levelIds.length) return [];
    return this.findAll({
      where: { levelId: { [Op.in]: levelIds } } as any,
      include: [{ association: "inventoryItem" }],
      order: [
        ["levelId", "ASC"],
        ["inventoryItemId", "ASC"],
      ],
    } as any);
  }

  async findByInventoryItemIds(
    inventoryItemIds: number[],
  ): Promise<InventoryLevelTemplate[]> {
    if (!inventoryItemIds.length) return [];
    return this.findAll({
      where: { inventoryItemId: { [Op.in]: inventoryItemIds } } as any,
    } as any);
  }

  async deleteByItemId(
    inventoryItemId: number,
    options?: { transaction?: Transaction },
  ): Promise<void> {
    await this.destroy({ inventoryItemId } as any, options);
  }
}
