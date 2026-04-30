import { Injectable } from '@nestjs/common';
import { DomainEvent } from '@shared/events/domain-events.enum';
import { OrderManagementOrderCancelledEvent } from '@shared/events/domain-events.classes';
import { OutboxPublisherService } from '@shared/events/outbox-publisher.service';
import { OrderNotFoundError } from '../../order-management.errors';
import { OrderRepository } from '../../infrastructure/repositories/order.repository';

@Injectable()
export class CancelOrderService {
  constructor(
    private readonly orders: OrderRepository,
    private readonly outbox: OutboxPublisherService,
  ) {}

  async execute(orderId: number, cancelledBy: number) {
    const order = await this.orders.findAggregateById(orderId);
    if (!order) throw new OrderNotFoundError();
    const cancelled = order.markCancelled();
    const saved = await this.orders.updateAggregate(cancelled);
    const props = saved!.toProps();
    const event = new OrderManagementOrderCancelledEvent(
      props.id!,
      props.franchiseId,
      props.franchiseeId,
      cancelledBy,
      props.lines.map((line) => ({
        orderItemId: line.id!,
        inventoryItemId: line.inventoryItemId,
        orderedQty: line.quantity,
        reservedQty: line.reservedQty,
        backorderedQty: line.backorderedQty,
      })),
    );

    await this.outbox.publish({
      eventName: DomainEvent.ORDER_MANAGEMENT_ORDER_CANCELLED,
      aggregateName: 'order',
      aggregateId: props.id!,
      payload: event as any,
    });

    return saved;
  }
}
