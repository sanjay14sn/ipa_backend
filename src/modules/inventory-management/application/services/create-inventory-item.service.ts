import { Injectable } from "@nestjs/common";
import { CreateInventoryItemDto } from "../dto/create-inventory-item.dto";
import { InventoryItemRepository } from "../../infrastructure/repositories/inventory-item.repository";
import { InventoryItemAggregate } from "../../domain/entities/inventory-item.aggregate";

@Injectable()
export class CreateInventoryItemService {
  constructor(private readonly items: InventoryItemRepository) {}

  async execute(dto: CreateInventoryItemDto) {
    const aggregate = InventoryItemAggregate.create({
      ...dto,
      sku:
        dto.sku?.trim() ||
        `INV-${Date.now().toString().slice(-6)}-${Math.floor(
          Math.random() * 1000,
        )
          .toString()
          .padStart(3, "0")}`,
    });
    return this.items.createAggregate(aggregate);
  }
}
