import { InventoryBalanceAggregate } from "../../domain/entities/inventory-balance.aggregate";
import { InventoryBalance } from "../persistence/inventory-balance.model";

export class InventoryBalanceMapper {
  static toDomain(model: InventoryBalance) {
    return new InventoryBalanceAggregate({
      id: model.id,
      inventoryItemId: model.inventoryItemId,
      locationId: model.locationId,
      onHandQty: model.onHandQty,
      reservedQty: model.reservedQty,
      onOrderQty: model.onOrderQty,
      weightedAverageCost: Number(model.weightedAverageCost ?? 0),
    });
  }

  static toPersistence(balance: InventoryBalanceAggregate) {
    return balance.toProps();
  }
}
