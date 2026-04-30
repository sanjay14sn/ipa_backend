import { Global, Module } from '@nestjs/common';
import { PaginationService } from './pagination/pagination.service';
import { EventPublisher } from './events/event-publisher';
import { OutboxPublisherService } from './events/outbox-publisher.service';

@Global()
@Module({
  providers: [PaginationService, EventPublisher, OutboxPublisherService],
  exports: [PaginationService, EventPublisher, OutboxPublisherService],
})
export class SharedKernelModule {}
