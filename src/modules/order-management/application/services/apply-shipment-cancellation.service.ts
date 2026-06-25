import { Injectable } from "@nestjs/common";
import { DomainEvent } from "@shared/events/domain-events.enum";
import {
  FulfillmentShipmentCancelledEvent,
  OrderManagementOrderCancelledEvent,
} from "@shared/events/domain-events.classes";
import { OrderLifecycleStatus } from "@shared/enums/domain.enums";
import { OutboxPublisherService } from "@shared/events/outbox-publisher.service";
import { OrderRepository } from "../../infrastructure/repositories/order.repository";
import { FranchiseNetworkReadFacade } from "@franchise-network/application/services/franchise-network-read.facade";
import { instructorIdsFromInvoicePreview } from "../utils/invoice-preview-participants";

@Injectable()
export class ApplyShipmentCancellationService {
  constructor(
    private readonly orders: OrderRepository,
    private readonly outbox: OutboxPublisherService,
    private readonly franchiseReads: FranchiseNetworkReadFacade,
  ) {}

  async execute(event: FulfillmentShipmentCancelledEvent) {
    const order = await this.orders.findAggregateById(event.orderId);
    if (!order) return;
    if (order.toProps().status === OrderLifecycleStatus.CANCELLED) return;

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
    const locationId =
      await this.franchiseReads.resolveWarehouseLocationIdForFranchise(
        props.franchiseId,
      );

    await this.outbox.publish({
      eventName: DomainEvent.ORDER_MANAGEMENT_ORDER_CANCELLED,
      aggregateName: "order",
      aggregateId: props.id!,
      payload: new OrderManagementOrderCancelledEvent(
        props.id!,
        props.franchiseId,
        props.franchiseeId,
        null,
        props.lines.map((line) => ({
          orderItemId: line.id!,
          inventoryItemId: line.inventoryItemId,
          orderedQty: line.quantity,
          reservedQty: line.reservedQty,
          backorderedQty: line.backorderedQty,
        })),
        locationId,
        props.orderType,
        instructorIds,
      ) as any,
    });
  }
}
