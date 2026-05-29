import { InventoryItemAggregate } from "../../domain/entities/inventory-item.aggregate";
import { InventoryItem } from "../persistence/inventory-item.model";

export class InventoryItemMapper {
  static toDomain(model: InventoryItem) {
    return new InventoryItemAggregate({
      id: model.id,
      sku: model.sku,
      itemCode: model.itemCode,
      isoCode: model.isoCode,
      name: model.name,
      description: model.description,
      category: model.category,
      lifecycleStatus: model.lifecycleStatus,
      inventoryType: model.inventoryType,
      unitOfMeasurement: model.unitOfMeasurement,
      reorderPoint: model.reorderPoint,
      safetyStock: model.safetyStock,
      reorderCycleDays: model.reorderCycleDays,
      isActive: model.isActive,
      unitPrice: Number(model.unitPrice ?? 0),
    });
  }

  static toPersistence(item: InventoryItemAggregate) {
    return item.toProps();
  }
}
