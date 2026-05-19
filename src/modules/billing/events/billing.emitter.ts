import { Injectable } from '@nestjs/common';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { OutboxPublisherService } from '@shared/events/outbox-publisher.service';
import { DomainEvent } from '@shared/events/domain-events.enum';
import {
  PaymentAbandonedEvent,
  PaymentVerifiedEvent,
} from '@shared/events/domain-events.classes';

@Injectable()
export class BillingEventEmitter {
  constructor(
    private readonly emitter: EventEmitter2,
    private readonly outbox: OutboxPublisherService,
  ) {}

  emitPaymentCaptured(event: PaymentVerifiedEvent) {
    return this.outbox.publish({
      eventName: DomainEvent.BILLING_PAYMENT_CAPTURED,
      aggregateName: 'franchisee-payment',
      aggregateId: event.paymentId,
      payload: event as unknown as Record<string, unknown>,
      correlationId: String(event.paymentId),
    });
  }

  emitPaymentVerified(event: PaymentVerifiedEvent) {
    return this.emitter.emitAsync(DomainEvent.PAYMENT_VERIFIED, event);
  }

  emitPaymentAbandoned(event: PaymentAbandonedEvent) {
    return this.emitter.emitAsync(DomainEvent.PAYMENT_ABANDONED, event);
  }
}
