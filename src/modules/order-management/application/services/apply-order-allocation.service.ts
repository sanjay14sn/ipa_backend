import { Injectable } from "@nestjs/common";
import { DomainEvent } from "@shared/events/domain-events.enum";
import {
  InventoryManagementOrderAllocatedEvent,
  OrderManagementOrderReadyToShipEvent,
} from "@shared/events/domain-events.classes";
import { OrderLifecycleStatus } from "@shared/enums/domain.enums";
import { OutboxPublisherService } from "@shared/events/outbox-publisher.service";
import { TransactionService } from "@infra/database/transaction.service";
import { OrderNotFoundError } from "../../order-management.errors";
import { OrderRepository } from "../../infrastructure/repositories/order.repository";

@Injectable()
export class ApplyOrderAllocationService {
  constructor(
    private readonly orders: OrderRepository,
    private readonly outbox: OutboxPublisherService,
    private readonly transactions: TransactionService,
  ) {}

  async execute(event: InventoryManagementOrderAllocatedEvent) {
    // Read-modify-write on allocationStatus/fulfillmentStatus and line
    // quantities, so it takes the row lock every other order mutator takes.
    // Unlocked, a concurrent cancel or refresh-allocation delivered alongside
    // ORDER_ALLOCATED silently loses one of the two updates.
    return this.transactions.run(async (t) => {
      const order = await this.orders.findAggregateByIdForUpdate(
        event.orderId,
        t,
      );
      if (!order) throw new OrderNotFoundError();

      if (order.toProps().status === OrderLifecycleStatus.CANCELLED) return null;

      const saved = await this.orders.updateAggregate(
        order.applyAllocation(event.items),
        { transaction: t },
      );
      const props = saved!.toProps();
      const readyEvent = new OrderManagementOrderReadyToShipEvent(
        props.id!,
        props.franchiseId,
        props.franchiseeId,
      );

      // Outbox row is written inside the same transaction; the publisher
      // dispatches after commit.
      await this.outbox.publish({
        eventName: DomainEvent.ORDER_MANAGEMENT_ORDER_READY_TO_SHIP,
        aggregateName: "order",
        aggregateId: props.id!,
        payload: readyEvent as any,
        transaction: t,
      });

      return saved;
    });
  }
}
