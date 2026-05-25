import { Injectable, Logger, OnModuleInit } from "@nestjs/common";
import { InventoryBootstrapRepository } from "../../infrastructure/repositories/inventory-bootstrap.repository";

@Injectable()
export class InventoryBootstrapService implements OnModuleInit {
  private readonly logger = new Logger(InventoryBootstrapService.name);

  constructor(private readonly bootstrapRepo: InventoryBootstrapRepository) {}

  async onModuleInit() {
    await this.ensureMainLocation();
    await this.seedInventoryItemsIfNeeded();
    await this.seedLevelTemplatesIfNeeded();
  }

  private async ensureMainLocation() {
    const existing = await this.bootstrapRepo.findMainLocation();
    if (existing) return existing;
    return this.bootstrapRepo.createMainLocation();
  }

  private async seedInventoryItemsIfNeeded() {
    const existingCount = await this.bootstrapRepo.countInventoryItems();
    if (existingCount > 0) return;

    const location = await this.ensureMainLocation();
    const sourceRows = await this.bootstrapRepo.listInventorySourceRecords();
    if (sourceRows.length === 0) return;

    for (const row of sourceRows) {
      await this.bootstrapRepo.createInventoryItem({
        id: row.id,
        sku: `INV-${String(row.id).padStart(6, "0")}`,
        itemCode: row.sku ?? null,
        isoCode: null,
        name: row.name,
        description: row.description ?? null,
        category: row.category ?? null,
        lifecycleStatus: "ACTIVE",
        inventoryType: "SALEABLE",
        unitOfMeasurement: "Numbers",
        reorderPoint: row.restockThreshold ?? 0,
        safetyStock: row.restockThreshold ?? 0,
        reorderCycleDays: 30,
        isActive: row.isActive,
      });

      await this.bootstrapRepo.createInventoryBalance({
        inventoryItemId: row.id,
        locationId: location.id,
        onHandQty: row.stockQuantity ?? 0,
        reservedQty: 0,
        onOrderQty: 0,
        weightedAverageCost: Number(row.unitPrice ?? 0),
      });
    }

    this.logger.log(
      `Seeded ${sourceRows.length} inventory items from source tables`,
    );
  }

  private async seedLevelTemplatesIfNeeded() {
    const existingCount = await this.bootstrapRepo.countLevelTemplates();
    if (existingCount > 0) return;

    const sourceRows = await this.bootstrapRepo.listLevelInventoryItemSources();
    if (sourceRows.length === 0) return;

    await this.bootstrapRepo.bulkCreateLevelTemplates(
      sourceRows.map((row) => ({
        levelId: row.levelId,
        inventoryItemId: row.inventoryId,
        defaultQuantity: row.defaultQuantity ?? 1,
      })),
    );

    this.logger.log(
      `Seeded ${sourceRows.length} level templates from source tables`,
    );
  }
}
