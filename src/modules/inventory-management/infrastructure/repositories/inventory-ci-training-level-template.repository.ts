import { Inject, Injectable } from "@nestjs/common";
import { Op, Sequelize, Transaction } from "@sequelize/core";
import { BaseRepository } from "@shared/repository/base.repository";
import { InventoryCITrainingLevelTemplate } from "../persistence/inventory-ci-training-level-template.model";

@Injectable()
export class InventoryCITrainingLevelTemplateRepository extends BaseRepository<
  InventoryCITrainingLevelTemplate,
  number
> {
  constructor(@Inject("SEQUELIZE") s: Sequelize) {
    super(InventoryCITrainingLevelTemplate, s);
  }

  async findByTrainingLevelId(
    ciTrainingLevelId: number,
  ): Promise<InventoryCITrainingLevelTemplate[]> {
    return this.findAll({
      where: { ciTrainingLevelId } as any,
      order: [["inventoryItemId", "ASC"]],
    } as any);
  }

  async findByTrainingLevelIdAndItemId(
    ciTrainingLevelId: number,
    inventoryItemId: number,
  ): Promise<InventoryCITrainingLevelTemplate | null> {
    return this.findOne({ ciTrainingLevelId, inventoryItemId } as any);
  }

  async createTemplate(
    ciTrainingLevelId: number,
    inventoryItemId: number,
    defaultQuantity: number,
  ): Promise<InventoryCITrainingLevelTemplate> {
    return this.create({
      ciTrainingLevelId,
      inventoryItemId,
      defaultQuantity,
    } as any);
  }

  async deleteByTrainingLevelAndItem(
    ciTrainingLevelId: number,
    inventoryItemId: number,
  ): Promise<void> {
    await this.destroy({ ciTrainingLevelId, inventoryItemId } as any);
  }

  async findByTrainingLevelIds(
    ciTrainingLevelIds: number[],
  ): Promise<InventoryCITrainingLevelTemplate[]> {
    if (!ciTrainingLevelIds.length) return [];
    return this.findAll({
      where: { ciTrainingLevelId: { [Op.in]: ciTrainingLevelIds } } as any,
      order: [
        ["ciTrainingLevelId", "ASC"],
        ["inventoryItemId", "ASC"],
      ],
    } as any);
  }

  async findByTrainingLevelIdsWithItem(
    ciTrainingLevelIds: number[],
  ): Promise<InventoryCITrainingLevelTemplate[]> {
    if (!ciTrainingLevelIds.length) return [];
    return this.findAll({
      where: { ciTrainingLevelId: { [Op.in]: ciTrainingLevelIds } } as any,
      include: [{ association: "inventoryItem" }],
      order: [
        ["ciTrainingLevelId", "ASC"],
        ["inventoryItemId", "ASC"],
      ],
    } as any);
  }

  async deleteByItemId(
    inventoryItemId: number,
    options?: { transaction?: Transaction },
  ): Promise<void> {
    await this.destroy({ inventoryItemId } as any, options);
  }
}
