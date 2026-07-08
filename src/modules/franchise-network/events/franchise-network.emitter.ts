import { Injectable } from "@nestjs/common";
import { OutboxPublisherService } from "@shared/events/outbox-publisher.service";
import { DomainEvent } from "@shared/events/domain-events.enum";
import { FranchiseApprovedEvent } from "@shared/events/domain-events.classes";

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
}
