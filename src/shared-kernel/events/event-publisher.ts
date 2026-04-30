import { Injectable } from '@nestjs/common';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { DomainEvent } from './domain-events.enum';

@Injectable()
export class EventPublisher {
  constructor(private readonly emitter: EventEmitter2) {}

  async publish(eventName: DomainEvent, payload: object): Promise<void> {
    await this.emitter.emitAsync(eventName, payload);
  }
}
