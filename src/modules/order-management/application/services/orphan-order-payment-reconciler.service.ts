import { Injectable, Logger, OnApplicationBootstrap } from "@nestjs/common";
import { Cron } from "@nestjs/schedule";
import { EventEmitter2 } from "@nestjs/event-emitter";
import { DomainEvent } from "@shared/events/domain-events.enum";
import { OutboxEventExhaustedEvent } from "@shared/events/domain-events.classes";
import { BillingReadFacade } from "@billing/application/services/billing-read.facade";
import { BillingCommandFacade } from "@billing/application/facades/billing-command.facade";
import { CompleteOrphanOrderPaymentService } from "./complete-orphan-order-payment.service";

/** An orphan younger than this may still be mid "verify → createOrder" on the client. */
const ORPHAN_WINDOW_MS = 30 * 60 * 1000;
/** Orphans processed per tick. */
const SWEEP_LIMIT = 20;
/** Transient failures on one payment before admins are alerted (never auto-refunded). */
const ALERT_AFTER_ATTEMPTS = 3;

/**
 * F1 backstop sweep for orphaned order payments (Completed, orderId NULL).
 *
 * Hosted in order-management — NOT in billing's payment reconciler — because
 * completion needs `CreateOrderService`, and billing must not import
 * order-management (order-management already forwardRef-imports billing; the
 * reverse edge would create a module cycle). Billing exposes the sweep source
 * and bookkeeping through its read/command facades instead.
 *
 * Repeated TRANSIENT failures alert admins (reusing the outbox-exhausted
 * notification, aggregate id = payment id) rather than auto-refunding: money
 * leaves only on deterministic evidence, never on a timer.
 */
@Injectable()
export class OrphanOrderPaymentReconcilerService
  implements OnApplicationBootstrap
{
  private readonly logger = new Logger(
    OrphanOrderPaymentReconcilerService.name,
  );
  private running = false;

  constructor(
    private readonly billingReads: BillingReadFacade,
    private readonly billingCommands: BillingCommandFacade,
    private readonly completeOrphan: CompleteOrphanOrderPaymentService,
    private readonly emitter: EventEmitter2,
  ) {}

  /** Startup catch-up; idempotent (the service re-checks the row before acting). */
  onApplicationBootstrap() {
    void this.runStartupCatchUp();
  }

  private async runStartupCatchUp(): Promise<void> {
    try {
      await this.reconcile();
    } catch (error) {
      this.logger.error(
        "Startup orphan-order-payment reconciliation failed",
        error instanceof Error ? error.stack : String(error),
      );
    }
  }

  @Cron("0 */15 * * * *", { timeZone: "Asia/Kolkata" })
  async reconcileOrphans() {
    await this.reconcile();
  }

  async reconcile(): Promise<void> {
    if (this.running) {
      this.logger.debug(
        "Orphan-payment reconciliation skipped: previous run still in progress",
      );
      return;
    }
    this.running = true;
    try {
      const orphans = await this.billingReads.listOrphanCompletedOrderPayments(
        new Date(Date.now() - ORPHAN_WINDOW_MS),
        SWEEP_LIMIT,
      );
      for (const orphan of orphans) {
        try {
          const outcome = await this.completeOrphan.execute(orphan.paymentId);
          this.logger.log(
            `Orphan payment ${orphan.paymentId}: recovery outcome '${outcome}'`,
          );
        } catch (err) {
          const msg = err instanceof Error ? err.message : String(err);
          this.logger.error(
            `Orphan payment ${orphan.paymentId}: transient recovery failure — ${msg}`,
          );
          const attempts =
            await this.billingCommands.recordOrphanOrderPaymentRecoveryAttempt(
              orphan.paymentId,
              msg,
            );
          if (attempts >= ALERT_AFTER_ATTEMPTS) {
            this.logger.error(
              `Orphan payment ${orphan.paymentId}: ${attempts} transient recovery failures — alerting admins (no auto-refund)`,
            );
            // Bare emit on purpose: the alert must not depend on the machinery
            // it is alerting about (mirrors the outbox relay's exhausted alert).
            this.emitter
              .emitAsync(
                DomainEvent.OUTBOX_EVENT_EXHAUSTED,
                new OutboxEventExhaustedEvent(
                  orphan.paymentId,
                  "order-management.orphan-order-payment-recovery",
                  String(orphan.paymentId),
                  msg,
                ),
              )
              .catch((alertError) =>
                this.logger.error(
                  `Failed to emit orphan-recovery alert for payment ${orphan.paymentId}: ${
                    alertError instanceof Error
                      ? alertError.message
                      : String(alertError)
                  }`,
                ),
              );
          }
        }
      }
    } finally {
      this.running = false;
    }
  }
}
