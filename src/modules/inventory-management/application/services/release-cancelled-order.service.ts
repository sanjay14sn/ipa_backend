import { Injectable } from "@nestjs/common";
import { DomainEvent } from "@shared/events/domain-events.enum";
import {
  InventoryManagementStockReleasedEvent,
  OrderManagementOrderCancelledEvent,
} from "@shared/events/domain-events.classes";
import { OutboxPublisherService } from "@shared/events/outbox-publisher.service";
import { EventIdempotencyRepository } from "@shared/repository/event-idempotency.repository";
import { TransactionService } from "@infra/database/transaction.service";
import { InventoryBalanceRepository } from "../../infrastructure/repositories/inventory-balance.repository";

@Injectable()
export class ReleaseCancelledOrderService {
  constructor(
    private readonly balances: InventoryBalanceRepository,
    private readonly outbox: OutboxPublisherService,
    private readonly transactions: TransactionService,
    private readonly idempotency: EventIdempotencyRepository,
  ) {}

  /**
   * Releases the cancelled order's demand from inventory in ONE transaction.
   * The idempotency tombstone (namespaced per consumer — ORDER_CANCELLED has
   * several listeners) commits atomically with the balance writes, so a
   * redelivered ORDER_CANCELLED can never double-release stock (returns null).
   * The STOCK_RELEASED event rides the same transaction (outbox afterCommit
   * dispatch).
   */
  async execute(event: OrderManagementOrderCancelledEvent) {
    const locationId = event.locationId ?? 1;

    return this.transactions.run(async (t) => {
      const recorded = await this.idempotency.recordOnce(
        `${DomainEvent.ORDER_MANAGEMENT_ORDER_CANCELLED}:release-stock`,
        String(event.orderId),
        { transaction: t },
      );
      if (!recorded) return null;

      for (const item of event.items) {
        const balance = await this.balances.findByItemAndLocationForUpdate(
          item.inventoryItemId,
          locationId,
          t,
        );
        if (!balance) continue;
        await this.balances.updateAggregate(
          balance.reduceOnOrderBy(Math.max(0, item.orderedQty)),
          { transaction: t },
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
        transaction: t,
      });

      return payload;
    });
  }
}
