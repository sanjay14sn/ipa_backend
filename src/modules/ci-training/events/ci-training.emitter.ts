import { Injectable } from "@nestjs/common";
import { Transaction } from "@sequelize/core";
import { OutboxPublisherService } from "@shared/events/outbox-publisher.service";
import { DomainEvent } from "@shared/events/domain-events.enum";
import { CiTrainingSessionAssignedEvent } from "@shared/events/domain-events.classes";

/**
 * Durable outbox publishes for ci-training facts other contexts react to
 * (communications notifies the CI when a session is assigned).
 */
@Injectable()
export class CITrainingEventEmitter {
  constructor(private readonly outbox: OutboxPublisherService) {}

  emitSessionAssigned(
    event: CiTrainingSessionAssignedEvent,
    transaction?: Transaction,
  ) {
    return this.outbox.publish({
      eventName: DomainEvent.CI_TRAINING_SESSION_ASSIGNED,
      aggregateName: "ci-training",
      aggregateId: event.trainingId,
      payload: event as unknown as Record<string, unknown>,
      correlationId: String(event.trainingId),
      transaction,
    });
  }
}
