import { Injectable } from '@nestjs/common';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { Transaction } from '@sequelize/core';
import { OutboxEventStatus } from '../enums/domain.enums';
import { OutboxEvent } from './outbox-event.model';

export type PublishOutboxEventInput = {
  eventName: string;
  aggregateName: string;
  aggregateId: number | string;
  payload: Record<string, unknown>;
  correlationId?: string | null;
  transaction?: Transaction;
};

@Injectable()
export class OutboxPublisherService {
  constructor(private readonly emitter: EventEmitter2) {}

  async publish(input: PublishOutboxEventInput): Promise<OutboxEvent> {
    const row = await OutboxEvent.create(
      {
        eventName: input.eventName,
        aggregateName: input.aggregateName,
        aggregateId: String(input.aggregateId),
        correlationId: input.correlationId ?? null,
        payload: input.payload,
        status: OutboxEventStatus.PENDING,
        occurredAt: new Date(),
      } as any,
      input.transaction ? { transaction: input.transaction } : undefined,
    );

    try {
      await this.emitter.emitAsync(input.eventName, input.payload);
      await OutboxEvent.sequelize?.query(
        'UPDATE "outbox_events" SET "status" = $1, "publishedAt" = $2, "failureReason" = NULL WHERE "id" = $3',
        {
          bind: [OutboxEventStatus.PUBLISHED, new Date(), row.id],
          ...(input.transaction ? { transaction: input.transaction } : {}),
        } as any,
      );
    } catch (error) {
      await OutboxEvent.sequelize?.query(
        'UPDATE "outbox_events" SET "status" = $1, "failureReason" = $2 WHERE "id" = $3',
        {
          bind: [
            OutboxEventStatus.FAILED,
            error instanceof Error ? error.message : String(error),
            row.id,
          ],
          ...(input.transaction ? { transaction: input.transaction } : {}),
        } as any,
      );
      throw error;
    }

    return row;
  }
}
