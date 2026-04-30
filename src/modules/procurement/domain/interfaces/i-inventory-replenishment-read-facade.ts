export const INVENTORY_REPLENISHMENT_READ_FACADE = Symbol(
  'IInventoryReplenishmentReadFacade',
);

export interface InventoryReplenishmentInputView {
  inventoryItemId: number;
  itemName: string;
  sku: string;
  reorderPoint: number;
  safetyStock: number;
  availableQty: number;
  onOrderQty: number;
  suggestedOrderQty: number;
}

export interface IInventoryReplenishmentReadFacade {
  getReplenishmentInputs(
    inventoryItemId: number,
  ): Promise<InventoryReplenishmentInputView | null>;
}
