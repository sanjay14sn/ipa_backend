import { Injectable } from "@nestjs/common";
import { DomainEvent } from "@shared/events/domain-events.enum";
import {
  InventoryManagementOrderAllocatedEvent,
  OrderManagementOrderReadyToShipEvent,
} from "@shared/events/domain-events.classes";
import { OrderLifecycleStatus } from "@shared/enums/domain.enums";
import { OutboxPublisherService } from "@shared/events/outbox-publisher.service";
import { OrderNotFoundError } from "../../order-management.errors";
import { OrderRepository } from "../../infrastructure/repositories/order.repository";

@Injectable()
export class ApplyOrderAllocationService {
  constructor(
    private readonly orders: OrderRepository,
    private readonly outbox: OutboxPublisherService,
  ) {}

  async execute(event: InventoryManagementOrderAllocatedEvent) {
    const order = await this.orders.findAggregateById(event.orderId);
    if (!order) throw new OrderNotFoundError();

    if (order.toProps().status === OrderLifecycleStatus.CANCELLED) return null;

    const saved = await this.orders.updateAggregate(
      order.applyAllocation(event.items),
    );
    const props = saved!.toProps();
    const readyEvent = new OrderManagementOrderReadyToShipEvent(
      props.id!,
      props.franchiseId,
      props.franchiseeId,
    );

    await this.outbox.publish({
      eventName: DomainEvent.ORDER_MANAGEMENT_ORDER_READY_TO_SHIP,
      aggregateName: "order",
      aggregateId: props.id!,
      payload: readyEvent as any,
    });

    return saved;
  }
}
