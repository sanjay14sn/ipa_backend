import { Injectable } from "@nestjs/common";
import { DomainEvent } from "@shared/events/domain-events.enum";
import {
  InventoryManagementStockReceivedEvent,
  ProcurementPurchaseReceiptPostedEvent,
} from "@shared/events/domain-events.classes";
import { OutboxPublisherService } from "@shared/events/outbox-publisher.service";
import { TransactionService } from "@infra/database/transaction.service";
import { InventoryBalanceAggregate } from "../../domain/entities/inventory-balance.aggregate";
import { InventoryBalanceRepository } from "../../infrastructure/repositories/inventory-balance.repository";

@Injectable()
export class ApplyProcurementReceiptService {
  constructor(
    private readonly balances: InventoryBalanceRepository,
    private readonly outbox: OutboxPublisherService,
    private readonly transactions: TransactionService,
  ) {}

  async execute(event: ProcurementPurchaseReceiptPostedEvent) {
    const locationId = event.locationId ?? 1;
    for (const item of event.items) {
      await this.transactions.run(async (t) => {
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
        await this.balances.updateAggregate(
          current.receive(item.receivedQty, item.unitCost),
          { transaction: t },
        );
      });
    }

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
    });

    return payload;
  }
}
