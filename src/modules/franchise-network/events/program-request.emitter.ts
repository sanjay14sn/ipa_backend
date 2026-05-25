import { Injectable } from "@nestjs/common";
import { EventEmitter2 } from "@nestjs/event-emitter";
import { DomainEvent } from "@shared/events/domain-events.enum";
import { ProgramRequestActivatedEvent } from "@shared/events/domain-events.classes";

@Injectable()
export class ProgramRequestEventEmitter {
  constructor(private readonly emitter: EventEmitter2) {}

  emitProgramRequestActivated(event: ProgramRequestActivatedEvent) {
    return this.emitter.emitAsync(DomainEvent.PROGRAM_REQUEST_ACTIVATED, event);
  }
}
