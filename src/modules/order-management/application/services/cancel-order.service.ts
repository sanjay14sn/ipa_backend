import { Injectable } from '@nestjs/common';
import { AdminJwtPayload } from '@infra/auth/auth.types';
import { DomainEvent } from '@shared/events/domain-events.enum';
import { OrderManagementOrderCancelledEvent } from '@shared/events/domain-events.classes';
import { OutboxPublisherService } from '@shared/events/outbox-publisher.service';
import { OrderNotFoundError } from '../../order-management.errors';
import { OrderRepository } from '../../infrastructure/repositories/order.repository';
import { OrderQueryService } from './order-query.service';
import { instructorIdsFromInvoicePreview } from '../utils/invoice-preview-participants';

@Injectable()
export class CancelOrderService {
  constructor(
    private readonly orders: OrderRepository,
    private readonly outbox: OutboxPublisherService,
    private readonly orderQueries: OrderQueryService,
  ) {}

  async execute(
    orderId: number,
    cancelledBy: number,
    admin?: AdminJwtPayload,
  ) {
    await this.orderQueries.assertAdminCanAccessOrder(orderId, admin);
    const order = await this.orders.findAggregateById(orderId);
    if (!order) throw new OrderNotFoundError();
    const cancelled = order.markCancelled();
    const saved = await this.orders.updateAggregate(cancelled);
    const props = saved!.toProps();
    const fromLines = props.lines
      .map((l) => l.instructorId)
      .filter((id): id is number => id != null);
    const fromInvoice = instructorIdsFromInvoicePreview(
      props.invoicePreview as Record<string, unknown> | null | undefined,
    );
    const instructorIds = [...new Set([...fromLines, ...fromInvoice])];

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
      props.orderType,
      instructorIds,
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
