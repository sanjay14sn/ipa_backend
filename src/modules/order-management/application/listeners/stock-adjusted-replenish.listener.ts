import { Injectable } from "@nestjs/common";
import { OnEvent } from "@nestjs/event-emitter";
import { DomainEvent } from "@shared/events/domain-events.enum";
import { InventoryManagementStockAdjustedEvent } from "@shared/events/domain-events.classes";
import { ReplenishBackordersAfterStockReceivedService } from "../services/replenish-backorders-after-stock-received.service";

/**
 * Reacts to manual stock adjustments. Positive deltas trigger the same
 * FIFO backorder replenishment that runs after a PO receipt. Negative
 * deltas reduce stock only — they cannot fulfil any backorders, so we
 * skip the work entirely.
 */
@Injectable()
export class StockAdjustedReplenishListener {
  constructor(
    private readonly replenish: ReplenishBackordersAfterStockReceivedService,
  ) {}

  @OnEvent(DomainEvent.INVENTORY_MANAGEMENT_STOCK_ADJUSTED, { async: true, suppressErrors: false })
  async handle(event: InventoryManagementStockAdjustedEvent) {
    if (event.deltaQty <= 0) return;
    await this.replenish.replenishForItems(
      [event.inventoryItemId],
      event.locationId,
    );
  }
}
