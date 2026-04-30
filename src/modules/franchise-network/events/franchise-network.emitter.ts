import { Injectable } from '@nestjs/common';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { DomainEvent } from '@shared/events/domain-events.enum';
import { FranchiseApprovedEvent } from '@shared/events/domain-events.classes';

@Injectable()
export class FranchiseNetworkEventEmitter {
  constructor(private readonly emitter: EventEmitter2) {}

  emitFranchiseApproved(event: FranchiseApprovedEvent) {
    return this.emitter.emitAsync(DomainEvent.FRANCHISE_APPROVED, event);
  }
}
