import { Injectable } from "@nestjs/common";
import { DomainEvent } from "@shared/events/domain-events.enum";
import {
  InventoryManagementStockReleasedEvent,
  OrderManagementOrderCancelledEvent,
} from "@shared/events/domain-events.classes";
import { OutboxPublisherService } from "@shared/events/outbox-publisher.service";
import { InventoryBalanceRepository } from "../../infrastructure/repositories/inventory-balance.repository";

@Injectable()
export class ReleaseCancelledOrderService {
  constructor(
    private readonly balances: InventoryBalanceRepository,
    private readonly outbox: OutboxPublisherService,
  ) {}

  async execute(event: OrderManagementOrderCancelledEvent) {
    const locationId = event.locationId ?? 1;
    for (const item of event.items) {
      const balance = await this.balances.findByItemAndLocation(
        item.inventoryItemId,
        locationId,
      );
      if (!balance) continue;
      await this.balances.updateAggregate(
        balance.reduceOnOrderBy(Math.max(0, item.orderedQty)),
      );
    }

    const payload = new InventoryManagementStockReleasedEvent(
      event.orderId,
      event.franchiseId,
      event.franchiseeId,
      event.items,
      locationId,
    );

    await this.outbox.publish({
      eventName: DomainEvent.INVENTORY_MANAGEMENT_STOCK_RELEASED,
      aggregateName: "inventory-balance",
      aggregateId: event.orderId,
      payload: payload as any,
    });

    return payload;
  }
}
