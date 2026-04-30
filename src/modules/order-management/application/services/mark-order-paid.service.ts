import { Injectable } from '@nestjs/common';
import { DomainEvent } from '@shared/events/domain-events.enum';
import { OrderManagementOrderPaidEvent } from '@shared/events/domain-events.classes';
import { OutboxPublisherService } from '@shared/events/outbox-publisher.service';
import { OrderPaymentStatus } from '@shared/enums/domain.enums';
import { OrderNotFoundError } from '../../order-management.errors';
import { OrderRepository } from '../../infrastructure/repositories/order.repository';

@Injectable()
export class MarkOrderPaidService {
  constructor(
    private readonly orders: OrderRepository,
    private readonly outbox: OutboxPublisherService,
  ) {}

  async execute(orderId: number) {
    const order = await this.orders.findAggregateById(orderId);
    if (!order) throw new OrderNotFoundError();
    if (order.toProps().paymentStatus === OrderPaymentStatus.FREE) {
      return order;
    }
    const paid = order.markPaid();
    const saved = await this.orders.updateAggregate(paid);
    const props = saved!.toProps();
    const event = new OrderManagementOrderPaidEvent(
      props.id!,
      props.franchiseId,
      props.franchiseeId,
      props.lines.map((line) => ({
        orderItemId: line.id!,
        inventoryItemId: line.inventoryItemId,
        orderedQty: line.quantity,
        reservedQty: line.reservedQty,
        backorderedQty: line.backorderedQty,
      })),
    );

    await this.outbox.publish({
      eventName: DomainEvent.ORDER_MANAGEMENT_ORDER_PAID,
      aggregateName: 'order',
      aggregateId: props.id!,
      payload: event as any,
    });

    return saved;
  }
}
