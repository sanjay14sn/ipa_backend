import { Injectable } from '@nestjs/common';
import { DomainEvent } from '@shared/events/domain-events.enum';
import {
  InventoryManagementStockReceivedEvent,
  ProcurementPurchaseReceiptPostedEvent,
} from '@shared/events/domain-events.classes';
import { OutboxPublisherService } from '@shared/events/outbox-publisher.service';
import { InventoryBalanceAggregate } from '../../domain/entities/inventory-balance.aggregate';
import { InventoryBalanceRepository } from '../../infrastructure/repositories/inventory-balance.repository';

@Injectable()
export class ApplyProcurementReceiptService {
  constructor(
    private readonly balances: InventoryBalanceRepository,
    private readonly outbox: OutboxPublisherService,
  ) {}

  async execute(event: ProcurementPurchaseReceiptPostedEvent) {
    for (const item of event.items) {
      const current =
        (await this.balances.findByItemAndLocation(item.inventoryItemId, 1)) ??
        (await this.balances.createAggregate(
          InventoryBalanceAggregate.create({
            inventoryItemId: item.inventoryItemId,
            locationId: 1,
            onHandQty: 0,
            reservedQty: 0,
            onOrderQty: 0,
            weightedAverageCost: 0,
          }),
        ));
      await this.balances.updateAggregate(
        current.receive(item.receivedQty, item.unitCost),
      );
    }

    const payload = new InventoryManagementStockReceivedEvent(
      event.purchaseOrderId,
      event.receiptId,
      event.items,
    );

    await this.outbox.publish({
      eventName: DomainEvent.INVENTORY_MANAGEMENT_STOCK_RECEIVED,
      aggregateName: 'inventory-balance',
      aggregateId: event.receiptId,
      payload: payload as any,
    });

    return payload;
  }
}
