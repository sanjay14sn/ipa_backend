import { Inject, Injectable } from "@nestjs/common";
import { Op, Sequelize, Transaction } from "@sequelize/core";
import { BaseRepository } from "@shared/repository/base.repository";
import { FranchiseKitItem } from "../persistence/franchise-kit-item.model";

@Injectable()
export class FranchiseKitItemRepository extends BaseRepository<
  FranchiseKitItem,
  number
> {
  constructor(@Inject("SEQUELIZE") s: Sequelize) {
    super(FranchiseKitItem, s);
  }

  async findAllOrdered(programId: number): Promise<FranchiseKitItem[]> {
    return this.findAll({
      where: { programId } as any,
      order: [["id", "ASC"]],
    } as any);
  }

  async findActiveItems(programId: number): Promise<FranchiseKitItem[]> {
    return this.findAll({
      where: { programId, isActive: true } as any,
      order: [["id", "ASC"]],
    } as any);
  }

  async findByIds(ids: number[]): Promise<FranchiseKitItem[]> {
    if (!ids.length) return [];
    return this.findAll({ where: { id: { [Op.in]: ids } } as any } as any);
  }

  async findByInventoryItemId(
    programId: number,
    inventoryItemId: number,
  ): Promise<FranchiseKitItem | null> {
    return this.findOne({ programId, inventoryItemId } as any);
  }

  async updateKitItem(
    id: number,
    patch: Record<string, unknown>,
    t: Transaction,
  ): Promise<void> {
    await this.update({ id } as any, patch as any, { transaction: t });
  }

  async deleteByIds(ids: number[], t: Transaction): Promise<void> {
    if (!ids.length) return;
    await this.destroy({ id: { [Op.in]: ids } } as any, { transaction: t });
  }
}
