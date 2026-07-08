import { Injectable } from "@nestjs/common";
import type { AdminJwtPayload } from "@infra/auth/auth.types";
import { PaymentService } from "@billing/application/services/payment.service";
import { OrderLifecycleStatus } from "@shared/enums/domain.enums";
import { ErrorException } from "@shared/errors/error-exception";
import { OrderNotFoundError } from "../../order-management.errors";
import { OrderRepository } from "../../infrastructure/repositories/order.repository";
import { OrderQueryService } from "./order-query.service";

/**
 * F25 standalone refund: `POST /admin/order/:id/refund` for orders that were
 * cancelled WITHOUT a refund (the historical shipment-path cancel, or an
 * explicit refund:false followed by second thoughts). Restricted to CANCELLED
 * orders — live orders refund through the cancel flow, never here. The
 * repository matcher already re-drives Completed|Refunding|RefundFailed rows,
 * so re-invoking after a failure is safe.
 */
@Injectable()
export class RefundOrderPaymentService {
  constructor(
    private readonly orders: OrderRepository,
    private readonly orderQueries: OrderQueryService,
    private readonly payments: PaymentService,
  ) {}

  async execute(orderId: number, admin?: AdminJwtPayload) {
    await this.orderQueries.assertAdminCanAccessOrder(orderId, admin);
    const order = await this.orders.findAggregateById(orderId);
    if (!order) throw new OrderNotFoundError();
    const props = order.toProps();
    if (props.status !== OrderLifecycleStatus.CANCELLED) {
      throw new ErrorException(
        "CONFLICT",
        "Only cancelled orders can be refunded here",
      );
    }
    return this.payments.refundCompletedOrderPaymentForOrder({
      orderId,
      franchiseeId: props.franchiseeId,
      reason: "admin_manual_refund",
      requirePayment: true,
    });
  }
}
