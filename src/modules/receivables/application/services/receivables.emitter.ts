import { Injectable } from "@nestjs/common";
import { OutboxPublisherService } from "@shared/events/outbox-publisher.service";
import { DomainEvent } from "@shared/events/domain-events.enum";
import {
  ReceivablesAgreementHoldAppliedEvent,
  ReceivablesAgreementHoldClearedEvent,
  ReceivablesInitialPayableCollectedEvent,
  ReceivablesInstallmentOverdueEvent,
  ReceivablesInstallmentPaidEvent,
  ReceivablesInstallmentReminderRequestedEvent,
  ReceivablesItemWaivedEvent,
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

  emitInstallmentPaid(event: ReceivablesInstallmentPaidEvent) {
    return this.outbox.publish({
      eventName: DomainEvent.RECEIVABLES_INSTALLMENT_PAID,
      aggregateName: "receivable-plan",
      aggregateId: event.planId,
      payload: event as unknown as Record<string, unknown>,
      correlationId: `${event.planId}:${event.receivableItemId}`,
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

  emitReceivableItemWaived(event: ReceivablesItemWaivedEvent) {
    return this.outbox.publish({
      eventName: DomainEvent.RECEIVABLES_ITEM_WAIVED,
      aggregateName: "receivable-plan",
      aggregateId: event.planId,
      payload: event as unknown as Record<string, unknown>,
      correlationId: `${event.planId}:${event.receivableItemId}:waived`,
    });
  }
}
