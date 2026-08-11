import { Injectable } from "@nestjs/common";
import { DomainEvent } from "@shared/events/domain-events.enum";
import {
  InventoryManagementOrderAllocatedEvent,
  InventoryManagementOrderBackorderedEvent,
  OrderManagementOrderPaidEvent,
} from "@shared/events/domain-events.classes";
import { OutboxPublisherService } from "@shared/events/outbox-publisher.service";
import { EventIdempotencyRepository } from "@shared/events/event-idempotency.repository";
import { TransactionService } from "@infra/database/transaction.service";
import {
  StockMovementBucket,
  StockMovementReason,
} from "@shared/enums/domain.enums";
import { InventoryBalanceAggregate } from "../../domain/entities/inventory-balance.aggregate";
import { InventoryBalanceRepository } from "../../infrastructure/repositories/inventory-balance.repository";
import { StockMovementRepository } from "../../infrastructure/repositories/stock-movement.repository";
import type { StockMovementDraft } from "../../index-contracts";

@Injectable()
export class AllocatePaidOrderService {
  constructor(
    private readonly balances: InventoryBalanceRepository,
    private readonly outbox: OutboxPublisherService,
    private readonly transactions: TransactionService,
    private readonly idempotency: EventIdempotencyRepository,
    private readonly movements: StockMovementRepository,
  ) {}

  /**
   * Allocates stock for every line of a paid order in ONE transaction —
   * all-or-nothing, so a mid-order failure can never leave some balances
   * mutated and others not. The idempotency tombstone is recorded inside the
   * same transaction: "recorded" always means "allocated and published", so a
   * redelivered or re-published ORDER_PAID is a clean no-op (returns null).
   * The outcome event rides the same transaction (outbox afterCommit
   * dispatch), so it is never emitted against uncommitted state.
   */
  async execute(event: OrderManagementOrderPaidEvent) {
    const locationId = event.locationId ?? 1;

    return this.transactions.run(async (t) => {
      const recorded = await this.idempotency.recordOnce(
        DomainEvent.ORDER_MANAGEMENT_ORDER_PAID,
        String(event.orderId),
        { transaction: t },
      );
      if (!recorded) return null;

      const lines = [];
      const movementDrafts: StockMovementDraft[] = [];
      let hasBackorder = false;

      for (const item of event.items) {
        const current =
          (await this.balances.findByItemAndLocationForUpdate(
            item.inventoryItemId,
            locationId,
            t,
          )) ??
          (await this.balances.createAggregate(
            InventoryBalanceAggregate.create({
              inventoryItemId: item.inventoryItemId,
              locationId,
              onHandQty: 0,
              reservedQty: 0,
              onOrderQty: 0,
              weightedAverageCost: 0,
            }),
            { transaction: t },
          ));
        const orderedQty = Math.max(0, item.orderedQty);
        let shelfCommittedQty = 0;
        let shortQty = 0;
        if (orderedQty > 0) {
          const result = current.allocateForPaidOrder(orderedQty);
          await this.balances.updateAggregate(result.balance, {
            transaction: t,
          });
          shelfCommittedQty = result.shelfCommittedQty;
          shortQty = result.shortQty;
          movementDrafts.push({
            inventoryItemId: item.inventoryItemId,
            locationId,
            movementType:
              shortQty > 0
                ? StockMovementReason.ORDER_BACKORDER
                : StockMovementReason.ORDER_RESERVE,
            bucket: StockMovementBucket.ON_ORDER,
            deltaQty: orderedQty,
            orderId: event.orderId,
          });
        }
        if (shortQty > 0) hasBackorder = true;
        lines.push({
          ...item,
          reservedQty: shelfCommittedQty,
          backorderedQty: shortQty,
        });
      }

      await this.movements.recordMovements(movementDrafts, { transaction: t });

      const payload = hasBackorder
        ? new InventoryManagementOrderBackorderedEvent(
            event.orderId,
            event.franchiseId,
            event.franchiseeId,
            lines,
            locationId,
          )
        : new InventoryManagementOrderAllocatedEvent(
            event.orderId,
            event.franchiseId,
            event.franchiseeId,
            lines,
            locationId,
          );

      await this.outbox.publish({
        eventName: hasBackorder
          ? DomainEvent.INVENTORY_MANAGEMENT_ORDER_BACKORDERED
          : DomainEvent.INVENTORY_MANAGEMENT_ORDER_ALLOCATED,
        aggregateName: "inventory-balance",
        aggregateId: event.orderId,
        payload: payload as any,
        transaction: t,
      });

      return payload;
    });
  }
}
