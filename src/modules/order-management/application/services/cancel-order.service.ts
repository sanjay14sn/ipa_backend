import { Injectable, Logger } from "@nestjs/common";
import type { AdminJwtPayload } from "@infra/auth/auth.types";
import { TransactionService } from "@infra/database/transaction.service";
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

type BeginRefundResult = Awaited<ReturnType<PaymentService["beginRefund"]>>;

/**
 * Order cancellation with money-moves-LAST ordering (F2 inversion):
 * one transaction contains the CANCELLED flip, the refund intent
 * (`beginRefund` → `Refunding` + idempotency key) and the ORDER_CANCELLED
 * outbox row — then, only after commit, the gateway refund settles. A crash
 * after commit leaves a `Refunding` row with its key persisted, which the
 * payment reconciler re-drives; the order can never end up refunded-but-live.
 */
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
    private readonly transactions: TransactionService,
  ) {}

  /**
   * Admin cancel. `options.refund` semantics:
   * - `true` / `false` — explicit (the admin order controller always sends one)
   * - `undefined` — money-safe default: refund when the order is PAID (used by
   *   the fulfillment cancel delegation, whose FE sends no body today — F25).
   */
  async execute(
    orderId: number,
    cancelledBy: number,
    admin?: AdminJwtPayload,
    options?: { refund?: boolean },
  ) {
    await this.orderQueries.assertAdminCanAccessOrder(orderId, admin);
    return this.cancelWithRefund(orderId, cancelledBy, {
      refund: options?.refund,
      refundReason: "admin_cancelled_order",
    });
  }

  async executeForFranchisee(
    orderId: number,
    franchiseeId: number,
    franchiseId: string,
  ) {
    return this.cancelWithRefund(orderId, null, {
      refund: true,
      refundReason: "franchisee_cancelled_order",
      owner: { franchiseeId, franchiseId },
    });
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

  private async cancelWithRefund(
    orderId: number,
    cancelledBy: number | null,
    opts: {
      /** undefined → refund iff the order is PAID (money-safe default). */
      refund?: boolean;
      refundReason: string;
      /** Franchisee path: ownership enforced against the locked row. */
      owner?: { franchiseeId: number; franchiseId: string };
    },
  ) {
    const begin = await this.transactions.run(
      async (t): Promise<BeginRefundResult | null> => {
        const order = await this.orders.findAggregateByIdForUpdate(orderId, t);
        if (!order) throw new OrderNotFoundError();
        const props = order.toProps();
        if (
          opts.owner &&
          (props.franchiseId !== opts.owner.franchiseId ||
            props.franchiseeId !== opts.owner.franchiseeId)
        ) {
          throw new ErrorException(
            "FORBIDDEN",
            "Order belongs to another franchise",
          );
        }
        if (props.status === OrderLifecycleStatus.CANCELLED) {
          throw new ErrorException(
            "CONFLICT",
            "Order has already been cancelled",
          );
        }
        const shipment = await this.shipments.findByOrderId(orderId);
        this.assertCancellable(order, shipment);

        // Every throwable read happens BEFORE the first write, so a failed
        // lookup can never leave a half-cancelled order behind (F2).
        const locationId =
          await this.franchiseReads.resolveWarehouseLocationIdForFranchise(
            props.franchiseId,
          );

        const isPaid = props.paymentStatus === OrderPaymentStatus.PAID;
        const shouldRefund = opts.refund ?? isPaid;

        const cancelled = order.markCancelled();
        await this.orders.updateAggregate(cancelled, { transaction: t });

        let begin: BeginRefundResult | null = null;
        if (shouldRefund) {
          begin = await this.payments.beginRefund({
            orderId,
            franchiseeId: opts.owner?.franchiseeId ?? props.franchiseeId,
            reason: opts.refundReason,
            // Not `isPaid`. An order marked paid by an admin carries no
            // payment row at all, so requiring one threw INVALID_STATE inside
            // this transaction and rolled the whole cancellation back — those
            // orders could never be cancelled. A missing payment means there
            // is nothing to refund, not that cancellation must fail.
            requirePayment: false,
            transaction: t,
          });
          if (isPaid && begin.kind === "skip") {
            // Still worth surfacing: it is also what a lost payment link looks
            // like, and that is a reconciliation problem rather than a no-op.
            this.logger.warn(
              `Order ${orderId} is PAID but has no completed payment record; cancelled without a refund`,
            );
          }
        }

        const cancelledProps = cancelled.toProps();
        const fromLines = cancelledProps.lines
          .map((l) => l.instructorId)
          .filter((id): id is number => id != null);
        const fromInvoice = instructorIdsFromInvoicePreview(
          cancelledProps.invoicePreview as
            | Record<string, unknown>
            | null
            | undefined,
        );
        const instructorIds = [...new Set([...fromLines, ...fromInvoice])];

        const event = new OrderManagementOrderCancelledEvent(
          cancelledProps.id!,
          cancelledProps.franchiseId,
          cancelledProps.franchiseeId,
          cancelledBy,
          cancelledProps.lines.map((line) => ({
            orderItemId: line.id!,
            inventoryItemId: line.inventoryItemId,
            orderedQty: line.quantity,
            reservedQty: line.reservedQty,
            backorderedQty: line.backorderedQty,
          })),
          locationId,
          cancelledProps.orderType,
          instructorIds,
        );

        await this.outbox.publish({
          eventName: DomainEvent.ORDER_MANAGEMENT_ORDER_CANCELLED,
          aggregateName: "order",
          aggregateId: cancelledProps.id!,
          payload: event as any,
          transaction: t,
        });

        return begin;
      },
    );

    // Money moves only after the cancel committed. A settle failure leaves the
    // payment Refunding/RefundFailed with its idempotency key persisted — the
    // payment reconciler re-drives it; the cancel itself must not be reported
    // as failed (it committed).
    if (begin && begin.kind === "proceed") {
      try {
        const settle = await this.payments.settleRefund({
          paymentId: begin.paymentId,
          orderId: begin.orderId,
          idempotencyKey: begin.idempotencyKey,
          razorpayPaymentId: begin.razorpayPaymentId,
          amountPaise: begin.amountPaise,
          reason: opts.refundReason,
        });
        if (settle.outcome === "failed") {
          const msg =
            settle.error instanceof Error
              ? settle.error.message
              : String(settle.error);
          this.logger.error(
            `Refund settlement failed after cancelling order ${orderId} (payment ${begin.paymentId}): ${msg} — reconciler will re-drive`,
          );
        }
      } catch (err) {
        // Even bookkeeping failures must not fail the (committed) cancel.
        this.logger.error(
          `Refund settlement crashed after cancelling order ${orderId} (payment ${begin.paymentId}): ${
            err instanceof Error ? err.message : String(err)
          } — payment stays Refunding; reconciler will re-drive`,
        );
      }
    }

    return this.orders.findAggregateById(orderId);
  }
}
