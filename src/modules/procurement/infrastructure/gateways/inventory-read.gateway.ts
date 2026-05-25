import { Injectable } from "@nestjs/common";
import { InventoryQueryService } from "@inventory-management/application/services/inventory-query.service";
import {
  IInventoryItemReadFacade,
  InventoryItemSummaryView,
} from "../../domain/interfaces/i-inventory-item-read-facade";
import {
  IInventoryReplenishmentReadFacade,
  InventoryReplenishmentInputView,
} from "../../domain/interfaces/i-inventory-replenishment-read-facade";

@Injectable()
export class InventoryReadGateway
  implements IInventoryItemReadFacade, IInventoryReplenishmentReadFacade
{
  constructor(private readonly inventoryQueries: InventoryQueryService) {}

  getInventoryItemSummary(
    inventoryItemId: number,
  ): Promise<InventoryItemSummaryView | null> {
    return this.inventoryQueries.getInventoryItemSummary(inventoryItemId);
  }

  getInventoryItemSummaries(
    inventoryItemIds: number[],
  ): Promise<InventoryItemSummaryView[]> {
    return this.inventoryQueries.getInventoryItemSummaries(inventoryItemIds);
  }

  getReplenishmentInputs(
    inventoryItemId: number,
  ): Promise<InventoryReplenishmentInputView | null> {
    return this.inventoryQueries.getReplenishmentInputs(inventoryItemId);
  }
}
