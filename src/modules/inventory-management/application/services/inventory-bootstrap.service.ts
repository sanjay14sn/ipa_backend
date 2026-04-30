import { Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { InventorySourceRecord } from '../../infrastructure/source-persistence/inventory-source.model';
import { LevelInventoryItemSourceRecord } from '../../infrastructure/source-persistence/level-inventory-item-source.model';
import { InventoryItem } from '../../infrastructure/persistence/inventory-item.model';
import { InventoryLocation } from '../../infrastructure/persistence/inventory-location.model';
import { InventoryBalance } from '../../infrastructure/persistence/inventory-balance.model';
import { InventoryLevelTemplate } from '../../infrastructure/persistence/inventory-level-template.model';

@Injectable()
export class InventoryBootstrapService implements OnModuleInit {
  private readonly logger = new Logger(InventoryBootstrapService.name);

  async onModuleInit() {
    await this.ensureMainLocation();
    await this.seedInventoryItemsIfNeeded();
    await this.seedLevelTemplatesIfNeeded();
  }

  private async ensureMainLocation() {
    const existing = await InventoryLocation.findOne({
      where: { code: 'MAIN_WH' } as any,
    } as any);
    if (existing) return existing;

    return InventoryLocation.create({
      code: 'MAIN_WH',
      name: 'Main Warehouse',
      isActive: true,
    } as any);
  }

  private async seedInventoryItemsIfNeeded() {
    const existingCount = await InventoryItem.count();
    if (existingCount > 0) return;

    const location = await this.ensureMainLocation();
    const sourceRows = await InventorySourceRecord.findAll({
      order: [['id', 'ASC']],
    } as any);
    if (sourceRows.length === 0) return;

    for (const row of sourceRows) {
      await InventoryItem.create({
        id: row.id,
        sku: `INV-${String(row.id).padStart(6, '0')}`,
        itemCode: row.sku ?? null,
        isoCode: null,
        name: row.name,
        description: row.description ?? null,
        categoryId: row.categoryId ?? null,
        lifecycleStatus: 'ACTIVE',
        inventoryType: 'SALEABLE',
        unitOfMeasurement: 'Numbers',
        reorderPoint: row.restockThreshold ?? 0,
        safetyStock: row.restockThreshold ?? 0,
        reorderCycleDays: 30,
        isActive: row.isActive,
      } as any);

      await InventoryBalance.create({
        inventoryItemId: row.id,
        locationId: location.id,
        onHandQty: row.stockQuantity ?? 0,
        reservedQty: 0,
        onOrderQty: 0,
        weightedAverageCost: Number(row.unitPrice ?? 0),
      } as any);
    }

    const sequelize = InventoryItem.sequelize;
    if (sequelize) {
      await sequelize.query(
        `SELECT setval(pg_get_serial_sequence('inventory_items', 'id'), COALESCE(MAX(id), 1), true) FROM inventory_items;`,
      );
    }

    this.logger.log(`Seeded ${sourceRows.length} inventory items from source tables`);
  }

  private async seedLevelTemplatesIfNeeded() {
    const existingCount = await InventoryLevelTemplate.count();
    if (existingCount > 0) return;

    const sourceRows = await LevelInventoryItemSourceRecord.findAll({
      order: [['levelId', 'ASC']],
    } as any);
    if (sourceRows.length === 0) return;

    await InventoryLevelTemplate.bulkCreate(
      sourceRows.map((row) => ({
        levelId: row.levelId,
        inventoryItemId: row.inventoryId,
        defaultQuantity: row.defaultQuantity ?? 1,
      })) as any,
    );

    this.logger.log(
      `Seeded ${sourceRows.length} level templates from source tables`,
    );
  }
}
