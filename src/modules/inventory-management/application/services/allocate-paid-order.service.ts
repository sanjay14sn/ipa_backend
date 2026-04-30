import { Injectable } from '@nestjs/common';
import { DomainEvent } from '@shared/events/domain-events.enum';
import {
  InventoryManagementOrderAllocatedEvent,
  InventoryManagementOrderBackorderedEvent,
  OrderManagementOrderPaidEvent,
} from '@shared/events/domain-events.classes';
import { OutboxPublisherService } from '@shared/events/outbox-publisher.service';
import { InventoryBalanceAggregate } from '../../domain/entities/inventory-balance.aggregate';
import { InventoryBalanceRepository } from '../../infrastructure/repositories/inventory-balance.repository';

@Injectable()
export class AllocatePaidOrderService {
  constructor(
    private readonly balances: InventoryBalanceRepository,
    private readonly outbox: OutboxPublisherService,
  ) {}

  async execute(event: OrderManagementOrderPaidEvent) {
    const lines = [];
    let hasBackorder = false;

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
      const result = current.reserve(item.orderedQty);
      if (result.balance !== current) {
        await this.balances.updateAggregate(result.balance);
      }
      if (result.backorderedQty > 0) hasBackorder = true;
      lines.push({
        ...item,
        reservedQty: result.reservedQty,
        backorderedQty: result.backorderedQty,
      });
    }

    const payload = hasBackorder
      ? new InventoryManagementOrderBackorderedEvent(
          event.orderId,
          event.franchiseId,
          event.franchiseeId,
          lines,
        )
      : new InventoryManagementOrderAllocatedEvent(
          event.orderId,
          event.franchiseId,
          event.franchiseeId,
          lines,
        );

    await this.outbox.publish({
      eventName: hasBackorder
        ? DomainEvent.INVENTORY_MANAGEMENT_ORDER_BACKORDERED
        : DomainEvent.INVENTORY_MANAGEMENT_ORDER_ALLOCATED,
      aggregateName: 'inventory-balance',
      aggregateId: event.orderId,
      payload: payload as any,
    });

    return payload;
  }
}
