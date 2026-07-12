import { Injectable } from "@nestjs/common";
import { Transaction } from "@sequelize/core";
import { OutboxPublisherService } from "@shared/events/outbox-publisher.service";
import { DomainEvent } from "@shared/events/domain-events.enum";
import {
  BillingPaymentRefundedEvent,
  PaymentAbandonedEvent,
  PaymentCapturedEvent,
} from "@shared/events/domain-events.classes";

@Injectable()
export class BillingEventEmitter {
  constructor(private readonly outbox: OutboxPublisherService) {}

  /**
   * The single capture-truth emission. `extras` carries transitional fields
   * (ciTrainingReceivableId/ciTrainingIds) that ci-training still reads from
   * the payload until its receivables absorption lands — they are NOT part of
   * the event class contract.
   */
  emitPaymentCaptured(
    event: PaymentCapturedEvent,
    extras: Record<string, unknown> = {},
  ) {
    return this.outbox.publish({
      eventName: DomainEvent.PAYMENT_CAPTURED,
      aggregateName: "franchisee-payment",
      aggregateId: event.paymentId,
      payload: {
        ...(event as unknown as Record<string, unknown>),
        ...extras,
      },
      correlationId: String(event.paymentId),
    });
  }

  /**
   * Durable refund-completed signal. Accepts the caller's transaction so the
   * outbox row commits atomically with the `Refunded` status flip (dispatch is
   * deferred to afterCommit by the publisher).
   */
  emitPaymentRefunded(
    event: BillingPaymentRefundedEvent,
    options?: { transaction?: Transaction },
  ) {
    return this.outbox.publish({
      eventName: DomainEvent.BILLING_PAYMENT_REFUNDED,
      aggregateName: "franchisee-payment",
      aggregateId: event.paymentId,
      payload: event as unknown as Record<string, unknown>,
      correlationId: String(event.paymentId),
      transaction: options?.transaction,
    });
  }

  emitPaymentAbandoned(event: PaymentAbandonedEvent) {
    return this.outbox.publish({
      eventName: DomainEvent.PAYMENT_ABANDONED,
      aggregateName: "franchisee-payment",
      aggregateId: event.paymentId,
      payload: event as unknown as Record<string, unknown>,
      correlationId: String(event.paymentId),
    });
  }
}
