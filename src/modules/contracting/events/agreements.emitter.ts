import { Injectable } from '@nestjs/common';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { OutboxPublisherService } from '@shared/events/outbox-publisher.service';
import { DomainEvent } from '@shared/events/domain-events.enum';
import {
  AgreementIssuedEvent,
  AgreementDraftReadyEvent,
  AgreementSignedEvent,
  CIAgreementIssuedEvent,
  CIAgreementFullySignedEvent,
} from '@shared/events/domain-events.classes';

@Injectable()
export class AgreementsEventEmitter {
  constructor(
    private readonly emitter: EventEmitter2,
    private readonly outbox: OutboxPublisherService,
  ) {}

  emitAgreementIssued(event: AgreementIssuedEvent) {
    return this.outbox.publish({
      eventName: DomainEvent.AGREEMENT_ISSUED,
      aggregateName: 'agreement',
      aggregateId: event.agreementId,
      payload: event as unknown as Record<string, unknown>,
      correlationId: String(event.agreementId),
    });
  }

  emitAgreementSigned(event: AgreementSignedEvent) {
    return this.emitter.emitAsync(DomainEvent.AGREEMENT_SIGNED, event);
  }

  emitAgreementDraftReady(event: AgreementDraftReadyEvent) {
    return this.emitter.emitAsync(DomainEvent.AGREEMENT_DRAFT_READY, event);
  }

  emitCiAgreementIssued(event: CIAgreementIssuedEvent) {
    return this.emitter.emitAsync(DomainEvent.CI_AGREEMENT_ISSUED, event);
  }

  /**
   * Schedules async listeners; callers that must not block on downstream BC work should not await.
   */
  emitCiAgreementFullySigned(event: CIAgreementFullySignedEvent) {
    return this.emitter.emitAsync(DomainEvent.CI_AGREEMENT_FULLY_SIGNED, event);
  }
}
