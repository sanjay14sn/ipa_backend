import { Injectable } from "@nestjs/common";
import { EventEmitter2 } from "@nestjs/event-emitter";
import { Transaction } from "@sequelize/core";
import { OutboxPublisherService } from "@shared/events/outbox-publisher.service";
import { DomainEvent } from "@shared/events/domain-events.enum";
import {
  AgreementIssuedEvent,
  AgreementDraftReadyEvent,
  AgreementSignedEvent,
  CIAgreementIssuedEvent,
  CIAgreementFullySignedEvent,
} from "@shared/events/domain-events.classes";

@Injectable()
export class AgreementsEventEmitter {
  constructor(
    private readonly emitter: EventEmitter2,
    private readonly outbox: OutboxPublisherService,
  ) {}

  emitAgreementIssued(event: AgreementIssuedEvent) {
    return this.outbox.publish({
      eventName: DomainEvent.AGREEMENT_ISSUED,
      aggregateName: "agreement",
      aggregateId: event.agreementId,
      payload: event as unknown as Record<string, unknown>,
      correlationId: String(event.agreementId),
    });
  }

  /**
   * Durable publish for AGREEMENT_SIGNED. The outbox row is written in the
   * caller's transaction so the event is guaranteed iff the agreement save commits.
   */
  emitAgreementSigned(event: AgreementSignedEvent, transaction?: Transaction) {
    return this.outbox.publish({
      eventName: DomainEvent.AGREEMENT_SIGNED,
      aggregateName: "agreement",
      aggregateId: event.agreementId,
      payload: event as unknown as Record<string, unknown>,
      correlationId: String(event.agreementId),
      transaction,
    });
  }

  emitAgreementDraftReady(event: AgreementDraftReadyEvent) {
    // The event contract allows a null draft id; fall back to the franchise id
    // so the outbox row always carries a stable aggregate reference.
    const aggregateId = event.agreementId ?? event.franchiseId;
    return this.outbox.publish({
      eventName: DomainEvent.AGREEMENT_DRAFT_READY,
      aggregateName: "agreement",
      aggregateId,
      payload: event as unknown as Record<string, unknown>,
      correlationId: String(aggregateId),
    });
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
