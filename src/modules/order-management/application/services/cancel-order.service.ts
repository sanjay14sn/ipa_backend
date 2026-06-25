import { Injectable, Logger } from "@nestjs/common";
import type { AdminJwtPayload } from "@infra/auth/auth.types";
import { PaymentService } from "@billing/application/services/payment.service";
import {
  OrderLifecycleStatus,
  OrderPaymentStatus,
} from "@shared/enums/domain.enums";
import { DomainEvent } from "@shared/events/domain-events.enum";
import { OrderManagementOrderCancelledEvent } from "@shared/events/domain-events.classes";
import { OutboxPublisherService } from "@shared/events/outbox-publisher.service";
import { ErrorException } from "@shared/errors/error-exception";
import {
  OrderNotCancellableError,
  OrderNotFoundError,
} from "../../order-management.errors";
import { OrderRepository } from "../../infrastructure/repositories/order.repository";
import { OrderQueryService } from "./order-query.service";
import { FranchiseNetworkReadFacade } from "@franchise-network/application/services/franchise-network-read.facade";
import { instructorIdsFromInvoicePreview } from "../utils/invoice-preview-participants";
import { evaluateOrderCancellationEligibility } from "../../domain/policies/order-cancellation.policy";
import { ShipmentReadRepository } from "../../infrastructure/repositories/shipment-read.repository";
import { OrderAggregate } from "../../domain/entities/order.aggregate";

@Injectable()
export class CancelOrderService {
  private readonly logger = new Logger(CancelOrderService.name);

  constructor(
    private readonly orders: OrderRepository,
    private readonly outbox: OutboxPublisherService,
    private readonly orderQueries: OrderQueryService,
    private readonly shipments: ShipmentReadRepository,
    private readonly payments: PaymentService,
    private readonly franchiseReads: FranchiseNetworkReadFacade,
  ) {}

  async execute(
    orderId: number,
    cancelledBy: number,
    admin?: AdminJwtPayload,
    options?: { refund?: boolean },
  ) {
    await this.orderQueries.assertAdminCanAccessOrder(orderId, admin);
    const order = await this.orders.findAggregateById(orderId);
    if (!order) throw new OrderNotFoundError();
    if (order.toProps().status === OrderLifecycleStatus.CANCELLED) {
      throw new ErrorException("CONFLICT", "Order has already been cancelled");
    }
    const shipment = await this.shipments.findByOrderId(orderId);
    this.assertCancellable(order, shipment);

    if (options?.refund === true) {
      const props = order.toProps();
      try {
        await this.payments.refundCompletedOrderPaymentForOrder({
          orderId,
          franchiseeId: props.franchiseeId,
          reason: "admin_cancelled_order",
          requirePayment: props.paymentStatus === OrderPaymentStatus.PAID,
        });
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        this.logger.warn(
          `Refund failed during admin cancel for order ${orderId}: ${msg}`,
        );
        throw err;
      }
    }

    return this.cancelOrder(order, cancelledBy);
  }

  async executeForFranchisee(
    orderId: number,
    franchiseeId: number,
    franchiseId: string,
  ) {
    const order = await this.orders.findAggregateById(orderId);
    if (!order) throw new OrderNotFoundError();
    const props = order.toProps();
    if (
      props.franchiseId !== franchiseId ||
      props.franchiseeId !== franchiseeId
    ) {
      throw new ErrorException(
        "FORBIDDEN",
        "Order belongs to another franchise",
      );
    }
    if (props.status === OrderLifecycleStatus.CANCELLED) {
      throw new ErrorException("CONFLICT", "Order has already been cancelled");
    }

    const shipment = await this.shipments.findByOrderId(orderId);
    this.assertCancellable(order, shipment);
    try {
      await this.payments.refundCompletedOrderPaymentForOrder({
        orderId,
        franchiseeId,
        reason: "franchisee_cancelled_order",
        requirePayment: props.paymentStatus === OrderPaymentStatus.PAID,
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      this.logger.warn(
        `Refund failed during franchisee cancel for order ${orderId}: ${msg}`,
      );
      throw err;
    }
    return this.cancelOrder(order, null);
  }

  private assertCancellable(
    order: OrderAggregate,
    shipment: { status?: string | null } | null,
  ) {
    const props = order.toProps();
    const eligibility = evaluateOrderCancellationEligibility({
      lifecycleStatus: props.status,
      fulfillmentStatus: props.fulfillmentStatus,
      shipment,
    });
    if (!eligibility.canCancel) {
      throw new OrderNotCancellableError(eligibility.reason ?? undefined);
    }
  }

  private async cancelOrder(order: OrderAggregate, cancelledBy: number | null) {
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
      locationId,
      props.orderType,
      instructorIds,
    );

    await this.outbox.publish({
      eventName: DomainEvent.ORDER_MANAGEMENT_ORDER_CANCELLED,
      aggregateName: "order",
      aggregateId: props.id!,
      payload: event as any,
    });

    return saved;
  }
}
