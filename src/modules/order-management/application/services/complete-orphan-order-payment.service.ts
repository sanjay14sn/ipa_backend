import { Injectable, Logger } from "@nestjs/common";
import { plainToInstance } from "class-transformer";
import { validate } from "class-validator";
import { PaymentRecordStatus, PaymentType } from "@shared/enums/domain.enums";
import { ErrorException } from "@shared/errors/error-exception";
import { BillingReadFacade } from "@billing/application/services/billing-read.facade";
import { BillingCommandFacade } from "@billing/application/facades/billing-command.facade";
import { CreateOrderDto } from "../dto/create-order.dto";
import { CreateOrderService } from "./create-order.service";

export type OrphanRecoveryOutcome =
  | "completed"
  | "skipped"
  | "already-linked"
  | "refunded";

/**
 * Rejections that will fail the same way on every retry — the cart in
 * `acquirerData` can no longer become an order, so the money is returned
 * (`refundOrphanOrderPayment`). Anything outside this set is treated as
 * transient and rethrown for the relay / reconciler to retry: money leaves
 * only on deterministic evidence, never on a timer.
 */
const DETERMINISTIC_REJECTION_CODES = new Set<string>([
  "BAD_REQUEST",
  "VALIDATION_FAILED",
  "NOT_FOUND",
  "FORBIDDEN",
  "INVALID_STATE",
  "STUDENT_NOT_FOUND",
]);

/**
 * F1 server-driven completion: a Completed ORDER_PAYMENT with `orderId=null`
 * is orphaned money. Rebuild the order server-side from the cart the FE stored
 * in `acquirerData` at initiate-time and run it through the normal unified
 * path (which re-checks pricing, ownership and the payment claim). If the cart
 * deterministically can't become an order any more, refund instead.
 */
@Injectable()
export class CompleteOrphanOrderPaymentService {
  private readonly logger = new Logger(CompleteOrphanOrderPaymentService.name);

  constructor(
    private readonly billingReads: BillingReadFacade,
    private readonly billingCommands: BillingCommandFacade,
    private readonly createOrder: CreateOrderService,
  ) {}

  async execute(paymentId: number): Promise<OrphanRecoveryOutcome> {
    const payment =
      await this.billingReads.getOrderPaymentForRecovery(paymentId);
    if (!payment) return "skipped";
    if (payment.status !== PaymentRecordStatus.Completed) return "skipped";
    if (payment.orderId != null) return "skipped";
    if (payment.type !== PaymentType.ORDER_PAYMENT) return "skipped";
    if (!payment.franchiseId || payment.franchiseeId == null) return "skipped";

    const acquirer = (payment.acquirerData ?? {}) as Record<string, unknown>;
    const dto = plainToInstance(CreateOrderDto, {
      studentIds: acquirer["studentIds"],
      instructorIds: acquirer["instructorIds"],
      startingKitItems: acquirer["startingKitItems"],
      customItems: acquirer["customItems"],
      franchiseKitItems: acquirer["franchiseKitItems"],
      franchiseKitProgramId: acquirer["franchiseKitProgramId"],
      notes: acquirer["notes"],
      // Claim key: `_applyPaymentRecord` atomically links the order to THIS
      // payment (orderId IS NULL + status=Completed guard) or CONFLICTs.
      paymentRecordId: payment.id,
    });

    const validationErrors = await validate(dto, { whitelist: true });
    if (validationErrors.length > 0) {
      const summary =
        validationErrors
          .map((e) => Object.values(e.constraints ?? {}).join("; "))
          .filter(Boolean)
          .join(" | ") || "acquirerData cart failed validation";
      this.logger.error(
        `Orphan payment ${paymentId}: stored cart is invalid — refunding. ${summary}`,
      );
      await this.billingCommands.refundOrphanOrderPayment({
        paymentId,
        reason: `invalid_cart: ${summary}`.slice(0, 500),
      });
      return "refunded";
    }

    try {
      await this.createOrder.executeUnified(
        dto,
        payment.franchiseId,
        payment.franchiseeId,
      );
      this.logger.log(
        `Orphan payment ${paymentId}: order created server-side from the stored cart`,
      );
      return "completed";
    } catch (err) {
      if (err instanceof ErrorException) {
        if (err.code === "CONFLICT") {
          // The payment-claim race was lost — some other path (late FE retry)
          // already linked an order to this payment. Not an orphan; no refund.
          this.logger.log(
            `Orphan payment ${paymentId}: already linked to an order (claim CONFLICT)`,
          );
          return "already-linked";
        }
        if (DETERMINISTIC_REJECTION_CODES.has(String(err.code))) {
          this.logger.warn(
            `Orphan payment ${paymentId}: order creation deterministically rejected (${err.code}: ${err.publicMessage}) — refunding`,
          );
          await this.billingCommands.refundOrphanOrderPayment({
            paymentId,
            reason: `order_rejected_${err.code}: ${err.publicMessage}`.slice(
              0,
              500,
            ),
          });
          return "refunded";
        }
      }
      // Transient (DB, downstream outage…): rethrow so the relay retries the
      // event / the reconciler counts the attempt.
      throw err;
    }
  }
}
