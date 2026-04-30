import { InventoryItemAggregate } from '../entities/inventory-item.aggregate';

export interface IInventoryItemRepository {
  create(item: InventoryItemAggregate): Promise<InventoryItemAggregate>;
  findById(id: number): Promise<InventoryItemAggregate | null>;
  findBySku(sku: string): Promise<InventoryItemAggregate | null>;
  update(item: InventoryItemAggregate): Promise<InventoryItemAggregate>;
}
