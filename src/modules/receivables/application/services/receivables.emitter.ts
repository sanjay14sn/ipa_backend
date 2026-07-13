import { Injectable } from "@nestjs/common";
import { OutboxPublisherService } from "@shared/events/outbox-publisher.service";
import { DomainEvent } from "@shared/events/domain-events.enum";
import {
  ReceivablesAgreementHoldAppliedEvent,
  ReceivablesAgreementHoldClearedEvent,
  ReceivablesInitialPayableCollectedEvent,
  ReceivablesInstallmentOverdueEvent,
  ReceivablesInstallmentReminderRequestedEvent,
  ReceivablesItemSettledEvent,
} from "@shared/events/domain-events.classes";

@Injectable()
export class ReceivablesEventEmitter {
  constructor(private readonly outbox: OutboxPublisherService) {}

  emitInitialPayableCollected(event: ReceivablesInitialPayableCollectedEvent) {
    return this.outbox.publish({
      eventName: DomainEvent.RECEIVABLES_INITIAL_PAYABLE_COLLECTED,
      aggregateName: "receivable-plan",
      aggregateId: event.planId,
      payload: event as unknown as Record<string, unknown>,
      correlationId: `${event.planId}:${event.receivableItemId}`,
    });
  }

  /** The single settlement fact — paid OR waived, every plan kind. */
  emitItemSettled(event: ReceivablesItemSettledEvent) {
    return this.outbox.publish({
      eventName: DomainEvent.RECEIVABLES_ITEM_SETTLED,
      aggregateName: "receivable-plan",
      aggregateId: event.planId,
      payload: event as unknown as Record<string, unknown>,
      correlationId: `${event.planId}:${event.receivableItemId}:${event.settlement}`,
    });
  }

  emitInstallmentOverdue(event: ReceivablesInstallmentOverdueEvent) {
    return this.outbox.publish({
      eventName: DomainEvent.RECEIVABLES_INSTALLMENT_OVERDUE,
      aggregateName: "receivable-plan",
      aggregateId: event.planId,
      payload: event as unknown as Record<string, unknown>,
      correlationId: `${event.planId}:${event.receivableItemId}`,
    });
  }

  emitAgreementHoldApplied(event: ReceivablesAgreementHoldAppliedEvent) {
    return this.outbox.publish({
      eventName: DomainEvent.RECEIVABLES_AGREEMENT_HOLD_APPLIED,
      aggregateName: "receivable-plan",
      aggregateId: event.planId,
      payload: event as unknown as Record<string, unknown>,
      correlationId: `${event.planId}:${event.receivableItemId}:hold`,
    });
  }

  emitAgreementHoldCleared(event: ReceivablesAgreementHoldClearedEvent) {
    return this.outbox.publish({
      eventName: DomainEvent.RECEIVABLES_AGREEMENT_HOLD_CLEARED,
      aggregateName: "receivable-plan",
      aggregateId: event.planId,
      payload: event as unknown as Record<string, unknown>,
      correlationId: `${event.planId}:hold-cleared`,
    });
  }

  emitInstallmentReminderRequested(
    event: ReceivablesInstallmentReminderRequestedEvent,
  ) {
    return this.outbox.publish({
      eventName: DomainEvent.RECEIVABLES_INSTALLMENT_REMINDER_REQUESTED,
      aggregateName: "receivable-plan",
      aggregateId: event.planId,
      payload: event as unknown as Record<string, unknown>,
      correlationId: `${event.planId}:${event.receivableItemId}:${event.reminderType}`,
    });
  }

}
