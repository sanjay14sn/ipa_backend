export const INVENTORY_ITEM_READ_FACADE = Symbol(
  'IInventoryItemReadFacade',
);

export interface InventoryItemSummaryView {
  id: number;
  name: string;
  sku: string;
  isActive: boolean;
}

export interface IInventoryItemReadFacade {
  getInventoryItemSummary(
    inventoryItemId: number,
  ): Promise<InventoryItemSummaryView | null>;
  getInventoryItemSummaries(
    inventoryItemIds: number[],
  ): Promise<InventoryItemSummaryView[]>;
}
