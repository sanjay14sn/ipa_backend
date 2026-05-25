import { InventoryBalanceAggregate } from "../entities/inventory-balance.aggregate";

export interface IInventoryBalanceRepository {
  create(
    balance: InventoryBalanceAggregate,
  ): Promise<InventoryBalanceAggregate>;
  findByItemAndLocation(
    inventoryItemId: number,
    locationId: number,
  ): Promise<InventoryBalanceAggregate | null>;
  update(
    balance: InventoryBalanceAggregate,
  ): Promise<InventoryBalanceAggregate>;
}
