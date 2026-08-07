import { Injectable } from '@nestjs/common';
import { Transaction } from '@sequelize/core';
import { OutboxPublisherService } from '@shared/events/outbox-publisher.service';
import { DomainEvent } from '@shared/events/domain-events.enum';
import {
  StudentLifecycleExpiringSoonEvent,
  StudentLifecycleInvalidatedEvent,
} from '@shared/events/domain-events.classes';

/**
 * This context's first event emitter. Both events are per-FRANCHISE DIGESTS
 * rather than per-student facts: one message listing every affected student,
 * because a franchise can hold dozens and dozens of emails is spam, not a
 * notification.
 *
 * `aggregateName` is "franchise", not "student": a digest spans many students so
 * no single student aggregate owns it, and the franchise IS the addressing unit
 * (the recipient is its franchisee). franchiseId is a stable string PK, so the
 * outbox row stays queryable — "show me every digest sent to FR-1" — which a
 * synthetic or random key would not be.
 */
@Injectable()
export class StudentsEventEmitter {
  constructor(private readonly outbox: OutboxPublisherService) {}

  emitLifecycleExpiringSoon(
    event: StudentLifecycleExpiringSoonEvent,
    transaction?: Transaction,
  ) {
    return this.outbox.publish({
      eventName: DomainEvent.STUDENT_LIFECYCLE_EXPIRING_SOON,
      aggregateName: 'franchise',
      aggregateId: event.franchiseId,
      payload: event as unknown as Record<string, unknown>,
      // Unique per digest, so a relayed row reads as "the T-7 digest for FR-1
      // on 2026-08-07" rather than just "FR-1".
      correlationId: `expiring-soon:${event.franchiseId}:${event.runDate}:t${event.threshold}`,
      transaction,
    });
  }

  emitLifecycleInvalidated(
    event: StudentLifecycleInvalidatedEvent,
    transaction?: Transaction,
  ) {
    return this.outbox.publish({
      eventName: DomainEvent.STUDENT_LIFECYCLE_INVALIDATED,
      aggregateName: 'franchise',
      aggregateId: event.franchiseId,
      payload: event as unknown as Record<string, unknown>,
      correlationId: `lifecycle-invalidated:${event.franchiseId}:${event.runDate}`,
      transaction,
    });
  }
}
