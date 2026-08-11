import { Injectable } from "@nestjs/common";
import { DomainEvent } from "@shared/events/domain-events.enum";
import {
  InventoryManagementStockReceivedEvent,
  ProcurementPurchaseReceiptPostedEvent,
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
export class ApplyProcurementReceiptService {
  constructor(
    private readonly balances: InventoryBalanceRepository,
    private readonly outbox: OutboxPublisherService,
    private readonly transactions: TransactionService,
    private readonly idempotency: EventIdempotencyRepository,
    private readonly movements: StockMovementRepository,
  ) {}

  /**
   * Applies a posted purchase receipt to inventory in ONE transaction (was
   * one transaction per item — a mid-receipt failure could apply stock for
   * some items and not others, with no way to replay just the missing ones).
   * The idempotency tombstone, keyed by receipt, commits atomically with the
   * balance writes, so a redelivered PURCHASE_RECEIPT_POSTED can never
   * double-receive stock (returns null). The STOCK_RECEIVED event rides the
   * same transaction (outbox afterCommit dispatch).
   */
  async execute(event: ProcurementPurchaseReceiptPostedEvent) {
    const locationId = event.locationId ?? 1;

    return this.transactions.run(async (t) => {
      const recorded = await this.idempotency.recordOnce(
        `${DomainEvent.PROCUREMENT_PURCHASE_RECEIPT_POSTED}:apply-stock`,
        String(event.receiptId),
        { transaction: t },
      );
      if (!recorded) return null;

      const movementDrafts: StockMovementDraft[] = [];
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
        const next = current.receive(item.receivedQty, item.unitCost);
        await this.balances.updateAggregate(next, { transaction: t });
        if (item.receivedQty > 0) {
          movementDrafts.push({
            inventoryItemId: item.inventoryItemId,
            locationId,
            movementType: StockMovementReason.SUPPLIER_RECEIVED,
            bucket: StockMovementBucket.ON_HAND,
            deltaQty: item.receivedQty,
            onHandAfter: next.toProps().onHandQty,
            purchaseReceiptId: event.receiptId,
            actorAdminId: event.receivedBy,
          });
        }
      }
      await this.movements.recordMovements(movementDrafts, { transaction: t });

      const payload = new InventoryManagementStockReceivedEvent(
        event.purchaseOrderId,
        event.receiptId,
        event.items,
        locationId,
      );

      await this.outbox.publish({
        eventName: DomainEvent.INVENTORY_MANAGEMENT_STOCK_RECEIVED,
        aggregateName: "inventory-balance",
        aggregateId: event.receiptId,
        payload: payload as any,
        transaction: t,
      });

      return payload;
    });
  }
}
