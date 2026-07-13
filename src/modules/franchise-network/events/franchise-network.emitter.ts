import { Injectable } from "@nestjs/common";
import type { Transaction } from "@sequelize/core";
import { OutboxPublisherService } from "@shared/events/outbox-publisher.service";
import { DomainEvent } from "@shared/events/domain-events.enum";
import {
  FranchiseApprovedEvent,
  FranchiseRejectedEvent,
} from "@shared/events/domain-events.classes";

@Injectable()
export class FranchiseNetworkEventEmitter {
  constructor(private readonly outbox: OutboxPublisherService) {}

  emitFranchiseApproved(event: FranchiseApprovedEvent) {
    return this.outbox.publish({
      eventName: DomainEvent.FRANCHISE_APPROVED,
      aggregateName: "franchise",
      aggregateId: event.franchiseId,
      payload: event as unknown as Record<string, unknown>,
      correlationId: String(event.franchiseId),
    });
  }

  /** Joins the rejection transaction so the status flip and event are atomic. */
  emitFranchiseRejected(event: FranchiseRejectedEvent, transaction?: Transaction) {
    return this.outbox.publish({
      eventName: DomainEvent.FRANCHISE_REJECTED,
      aggregateName: "franchise",
      aggregateId: event.franchiseId,
      payload: event as unknown as Record<string, unknown>,
      correlationId: String(event.franchiseId),
      transaction,
    });
  }
}
