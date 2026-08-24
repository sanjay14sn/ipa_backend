import { Injectable, Logger, OnApplicationBootstrap } from "@nestjs/common";
import { Cron } from "@nestjs/schedule";
import { PaymentRecordStatus } from "@shared/enums/domain.enums";
import { PaymentAbandonedEvent } from "@shared/events/domain-events.classes";
import { FranchiseePaymentRepository } from "../../infrastructure/repositories/franchisee-payment.repository";
import { RazorpayGateway } from "../../infrastructure/gateways/razorpay.gateway";
import { FranchiseePaymentMapper } from "../../infrastructure/mappers/franchisee-payment.mapper";
import { BillingEventEmitter } from "../../events/billing.emitter";
import { PaymentService } from "./payment.service";
import type { FranchiseePayment } from "../../infrastructure/persistence/franchisee-payment.model";

/** A Pending row younger than this is presumed still mid-checkout. */
const STALE_PENDING_WINDOW_MS = 30 * 60 * 1000;
/** Pending rows older than this with zero/all-failed gateway attempts are abandoned. */
const ABANDON_AFTER_MS = 24 * 60 * 60 * 1000;
/** Refunding/RefundFailed rows untouched for this long are probed / re-driven. */
const STUCK_REFUND_WINDOW_MS = 30 * 60 * 1000;
/** Rows per sweep per tick. */
const SWEEP_LIMIT = 20;

/**
 * Gateway reconciliation (F22 + F2): the webhook is the fast path; this cron
 * is the backstop that makes the gateway — not the browser — the source of
 * payment truth. Two sweeps:
 *
 * (a) stale-Pending: rows stuck `Pending` past the window are checked against
 *     `orders.fetchPayments`. Captured ⇒ complete via the shared capture path
 *     (F1's orphan listener then creates the order). Zero/all-failed attempts
 *     after 24h ⇒ abandon (entity path, gateway-confirmed — NOT client-trust).
 *     A `null` gateway response (mock/dev) is inconclusive: always skip.
 *
 * (b) stuck-refunds: `Refunding` rows with a recorded gateway refund id are
 *     probed with `fetchRefund`; `RefundFailed` rows (and `Refunding` rows
 *     that never got a gateway id) are re-driven through the refund phases —
 *     the persisted idempotency key makes the gateway deduplicate.
 */
@Injectable()
export class PaymentReconcilerService implements OnApplicationBootstrap {
  private readonly logger = new Logger(PaymentReconcilerService.name);
  private running = false;

  constructor(
    private readonly payments: FranchiseePaymentRepository,
    private readonly gateway: RazorpayGateway,
    private readonly paymentService: PaymentService,
    private readonly billingEmitter: BillingEventEmitter,
  ) {}

  /**
   * Catch-up run on startup reconciles anything that went stale while the
   * process was down. Both sweeps are idempotent (row locks + status
   * re-checks), so running on every boot is safe.
   */
  onApplicationBootstrap() {
    void this.runStartupCatchUp();
  }

  private async runStartupCatchUp(): Promise<void> {
    try {
      await this.reconcile();
    } catch (error) {
      this.logger.error(
        "Startup payment reconciliation failed",
        error instanceof Error ? error.stack : String(error),
      );
    }
  }

  @Cron("0 */15 * * * *", { timeZone: "Asia/Kolkata" })
  async reconcilePayments() {
    await this.reconcile();
  }

  async reconcile(): Promise<void> {
    if (this.running) {
      this.logger.debug(
        "Payment reconciliation skipped: previous run still in progress",
      );
      return;
    }
    this.running = true;
    try {
      await this.sweepStalePendingPayments();
      await this.sweepStuckRefunds();
    } finally {
      this.running = false;
    }
  }

  private async sweepStalePendingPayments(): Promise<void> {
    const rows = await this.payments.findStalePendingPayments(
      new Date(Date.now() - STALE_PENDING_WINDOW_MS),
      SWEEP_LIMIT,
    );
    for (const row of rows) {
      try {
        const gatewayPayments = await this.gateway.fetchPaymentsForOrder(
          row.razorpayOrderId,
        );
        if (gatewayPayments === null) continue; // mock/dev — inconclusive, never terminal

        const captured = gatewayPayments.find((p) => p.status === "captured");
        if (captured) {
          this.logger.log(
            `Stale Pending payment ${row.id} is captured at the gateway (${captured.id}) — completing`,
          );
          await this.paymentService.applyGatewayCapture({
            razorpayOrderId: row.razorpayOrderId,
            razorpayPaymentId: captured.id,
          });
          continue;
        }

        const olderThan24h =
          new Date(row.createdAt).getTime() < Date.now() - ABANDON_AFTER_MS;
        const allFailed =
          gatewayPayments.length === 0 ||
          gatewayPayments.every((p) => p.status === "failed");
        if (olderThan24h && allFailed) {
          await this.abandonStalePending(row);
        }
        // Anything else (authorized / young / mixed) — leave Pending for a later tick.
      } catch (err) {
        this.logger.error(
          `Stale-Pending sweep failed for payment ${row.id}: ${
            err instanceof Error ? err.message : String(err)
          }`,
        );
      }
    }
  }

  /**
   * Gateway-confirmed abandonment: mirrors `reportPaymentAbandoned`'s
   * persistence + event (so e.g. CI-training receivables detach), but is
   * driven by gateway evidence instead of the client's say-so.
   */
  private async abandonStalePending(row: FranchiseePayment): Promise<void> {
    const entity = FranchiseePaymentMapper.toDomain(row);
    const note =
      "reconciler: no captured payment at the gateway 24h after initiation";
    const abandoned = entity.abandon(note);
    if (abandoned === entity) return;
    await this.payments.updateById(entity.id, abandoned.toAbandonPatch());
    this.logger.log(`Payment ${entity.id} marked Failed — reconciler abandon`);

    const acquirer = (entity.acquirerData ?? null) as {
      orderId?: number;
    } | null;
    await this.billingEmitter.emitPaymentAbandoned(
      new PaymentAbandonedEvent(
        entity.id,
        entity.type,
        entity.franchiseeId ?? null,
        entity.courseInstructorId ?? null,
        entity.orderId ?? acquirer?.orderId ?? null,
        note,
        entity.payerType ?? null,
      ),
    );
  }

  private async sweepStuckRefunds(): Promise<void> {
    const rows = await this.payments.findStuckRefunds(
      new Date(Date.now() - STUCK_REFUND_WINDOW_MS),
      SWEEP_LIMIT,
    );
    for (const row of rows) {
      try {
        const acquirer = (row.acquirerData ?? {}) as Record<string, unknown>;
        const refundGatewayId =
          typeof acquirer["refundGatewayId"] === "string"
            ? (acquirer["refundGatewayId"] as string)
            : null;

        if (
          row.status === PaymentRecordStatus.Refunding &&
          refundGatewayId &&
          row.razorpayPaymentId
        ) {
          const remote = await this.gateway.fetchRefund(refundGatewayId);
          if (!remote) continue; // mock/dev — inconclusive
          if (remote.status === "processed") {
            await this.paymentService.applyGatewayRefundOutcome({
              refundId: refundGatewayId,
              razorpayPaymentId: row.razorpayPaymentId,
              outcome: "processed",
            });
          } else if (remote.status === "failed") {
            await this.paymentService.applyGatewayRefundOutcome({
              refundId: refundGatewayId,
              razorpayPaymentId: row.razorpayPaymentId,
              outcome: "failed",
            });
          }
          // still pending at the gateway — keep waiting
          continue;
        }

        // RefundFailed, or Refunding that never recorded a gateway refund id:
        // re-drive the settle with the persisted idempotency key.
        await this.paymentService.redriveRefund(row.id);
      } catch (err) {
        this.logger.error(
          `Stuck-refund sweep failed for payment ${row.id}: ${
            err instanceof Error ? err.message : String(err)
          }`,
        );
      }
    }
  }
}
