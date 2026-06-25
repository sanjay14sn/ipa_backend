import { Injectable } from "@nestjs/common";
import { DomainEvent } from "@shared/events/domain-events.enum";
import {
  InventoryManagementOrderAllocatedEvent,
  InventoryManagementOrderBackorderedEvent,
  OrderManagementOrderPaidEvent,
} from "@shared/events/domain-events.classes";
import { OutboxPublisherService } from "@shared/events/outbox-publisher.service";
import { TransactionService } from "@infra/database/transaction.service";
import { InventoryBalanceAggregate } from "../../domain/entities/inventory-balance.aggregate";
import { InventoryBalanceRepository } from "../../infrastructure/repositories/inventory-balance.repository";

@Injectable()
export class AllocatePaidOrderService {
  constructor(
    private readonly balances: InventoryBalanceRepository,
    private readonly outbox: OutboxPublisherService,
    private readonly transactions: TransactionService,
  ) {}

  async execute(event: OrderManagementOrderPaidEvent) {
    const locationId = event.locationId ?? 1;
    const lines = [];
    let hasBackorder = false;

    for (const item of event.items) {
      const result = await this.transactions.run(async (t) => {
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
        if (orderedQty === 0) {
          return { shelfCommittedQty: 0, shortQty: 0 };
        }
        const { balance, shelfCommittedQty, shortQty } =
          current.allocateForPaidOrder(orderedQty);
        await this.balances.updateAggregate(balance, { transaction: t });
        return { shelfCommittedQty, shortQty };
      });
      if (result.shortQty > 0) hasBackorder = true;
      lines.push({
        ...item,
        reservedQty: result.shelfCommittedQty,
        backorderedQty: result.shortQty,
      });
    }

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
    });

    return payload;
  }
}
