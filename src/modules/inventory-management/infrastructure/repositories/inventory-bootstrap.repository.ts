import { Injectable } from "@nestjs/common";
import { InventorySourceRecord } from "../source-persistence/inventory-source.model";
import { LevelInventoryItemSourceRecord } from "../source-persistence/level-inventory-item-source.model";
import { InventoryItem } from "../persistence/inventory-item.model";
import { InventoryLocation } from "../persistence/inventory-location.model";
import { InventoryBalance } from "../persistence/inventory-balance.model";
import { InventoryLevelTemplate } from "../persistence/inventory-level-template.model";

@Injectable()
export class InventoryBootstrapRepository {
  async findMainLocation(): Promise<InventoryLocation | null> {
    return InventoryLocation.findOne({
      where: { code: "MAIN_WH" } as any,
    } as any);
  }

  async createMainLocation(): Promise<InventoryLocation> {
    return InventoryLocation.create({
      code: "MAIN_WH",
      name: "Main Warehouse",
      isActive: true,
    } as any);
  }

  async countInventoryItems(): Promise<number> {
    return InventoryItem.count() as unknown as number;
  }

  async listInventorySourceRecords(): Promise<InventorySourceRecord[]> {
    return InventorySourceRecord.findAll({ order: [["id", "ASC"]] } as any);
  }

  async createInventoryItem(props: Record<string, unknown>): Promise<void> {
    await InventoryItem.create(props as any);
  }

  async createInventoryBalance(props: Record<string, unknown>): Promise<void> {
    await InventoryBalance.create(props as any);
  }

  async countLevelTemplates(): Promise<number> {
    return InventoryLevelTemplate.count() as unknown as number;
  }

  async listLevelInventoryItemSources(): Promise<
    LevelInventoryItemSourceRecord[]
  > {
    return LevelInventoryItemSourceRecord.findAll({
      order: [["levelId", "ASC"]],
    } as any);
  }

  async bulkCreateLevelTemplates(
    rows: Record<string, unknown>[],
  ): Promise<void> {
    await InventoryLevelTemplate.bulkCreate(rows as any);
  }
}
