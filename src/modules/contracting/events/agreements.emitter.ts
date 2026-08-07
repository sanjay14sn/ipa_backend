import { Injectable } from "@nestjs/common";
import { Transaction } from "@sequelize/core";
import { OutboxPublisherService } from "@shared/events/outbox-publisher.service";
import { DomainEvent } from "@shared/events/domain-events.enum";
import {
  AgreementDraftReadyEvent,
  AgreementExpiringSoonEvent,
  AgreementLifecycleEvent,
  AgreementSignedEvent,
} from "@shared/events/domain-events.classes";

/**
 * Every contracting event is a durable outbox publish (after-commit dispatch
 * when a transaction is passed) — agreements are business contracts other
 * contexts depend on. One lifecycle payload shape for every kind.
 */
@Injectable()
export class AgreementsEventEmitter {
  constructor(private readonly outbox: OutboxPublisherService) {}

  private publishLifecycle(
    eventName: DomainEvent,
    event: AgreementLifecycleEvent,
    transaction?: Transaction,
  ) {
    return this.outbox.publish({
      eventName,
      aggregateName: "agreement",
      aggregateId: event.agreementId,
      payload: event as unknown as Record<string, unknown>,
      correlationId: String(event.agreementId),
      transaction,
    });
  }

  emitAgreementIssued(event: AgreementLifecycleEvent, transaction?: Transaction) {
    return this.publishLifecycle(DomainEvent.AGREEMENT_ISSUED, event, transaction);
  }

  emitAgreementActivated(
    event: AgreementLifecycleEvent,
    transaction?: Transaction,
  ) {
    return this.publishLifecycle(
      DomainEvent.AGREEMENT_ACTIVATED,
      event,
      transaction,
    );
  }

  emitAgreementSuspended(
    event: AgreementLifecycleEvent,
    transaction?: Transaction,
  ) {
    return this.publishLifecycle(
      DomainEvent.AGREEMENT_SUSPENDED,
      event,
      transaction,
    );
  }

  emitAgreementReactivated(
    event: AgreementLifecycleEvent,
    transaction?: Transaction,
  ) {
    return this.publishLifecycle(
      DomainEvent.AGREEMENT_REACTIVATED,
      event,
      transaction,
    );
  }

  emitAgreementExpired(event: AgreementLifecycleEvent, transaction?: Transaction) {
    return this.publishLifecycle(DomainEvent.AGREEMENT_EXPIRED, event, transaction);
  }

  /**
   * Advance warning. Cannot reuse publishLifecycle — that is typed to
   * AgreementLifecycleEvent, and this payload is a different shape on purpose.
   * The threshold rides the correlationId so a relayed row is identifiable as
   * "the T-7 warning for agreement 42" rather than just "agreement 42".
   */
  emitAgreementExpiringSoon(
    event: AgreementExpiringSoonEvent,
    transaction?: Transaction,
  ) {
    return this.outbox.publish({
      eventName: DomainEvent.AGREEMENT_EXPIRING_SOON,
      aggregateName: "agreement",
      aggregateId: event.agreementId,
      payload: event as unknown as Record<string, unknown>,
      correlationId: `${event.agreementId}:expiring-soon:t${event.thresholdDays}`,
      transaction,
    });
  }

  emitAgreementSuperseded(
    event: AgreementLifecycleEvent,
    transaction?: Transaction,
  ) {
    return this.publishLifecycle(
      DomainEvent.AGREEMENT_SUPERSEDED,
      event,
      transaction,
    );
  }

  emitAgreementVoided(event: AgreementLifecycleEvent, transaction?: Transaction) {
    return this.publishLifecycle(DomainEvent.AGREEMENT_VOIDED, event, transaction);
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
}
