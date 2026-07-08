import { Global, Module } from '@nestjs/common';
import { PaginationService } from './pagination/pagination.service';
import { EventPublisher } from './events/event-publisher';
import { OutboxPublisherService } from './events/outbox-publisher.service';
import { OutboxRelayService } from './events/outbox-relay.service';

@Global()
@Module({
  providers: [
    PaginationService,
    EventPublisher,
    OutboxPublisherService,
    OutboxRelayService,
  ],
  exports: [PaginationService, EventPublisher, OutboxPublisherService],
})
export class SharedKernelModule {}
