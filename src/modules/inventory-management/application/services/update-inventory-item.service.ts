import { Injectable } from "@nestjs/common";
import { UpdateInventoryItemDto } from "../dto/update-inventory-item.dto";
import { InventoryItemRepository } from "../../infrastructure/repositories/inventory-item.repository";
import { InventoryItemNotFoundError } from "../../inventory-management.errors";

@Injectable()
export class UpdateInventoryItemService {
  constructor(private readonly items: InventoryItemRepository) {}

  async execute(id: number, dto: UpdateInventoryItemDto) {
    const current = await this.items.findAggregateById(id);
    if (!current) throw new InventoryItemNotFoundError();
    return this.items.updateAggregate(current.update(dto));
  }
}
