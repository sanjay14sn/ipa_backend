import { AsyncResource } from 'node:async_hooks';
import { Injectable, Logger } from '@nestjs/common';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { Transaction } from '@sequelize/core';
import { OutboxEventStatus } from '../enums/domain.enums';
import { OutboxEventRepository } from '../repository/outbox-event.repository';
import { OutboxEvent } from './outbox-event.model';

export type PublishOutboxEventInput = {
  eventName: string;
  aggregateName: string;
  aggregateId: number | string;
  payload: Record<string, unknown>;
  correlationId?: string | null;
  transaction?: Transaction;
};

/** First retry delay; doubles per attempt (30s, 60s, 120s, …). */
const BASE_RETRY_DELAY_MS = 30_000;
/** Backoff ceiling. */
const MAX_RETRY_DELAY_MS = 3_600_000;

@Injectable()
export class OutboxPublisherService {
  private readonly logger = new Logger(OutboxPublisherService.name);

  /**
   * Async context captured at construction (module init — no transaction).
   * Sequelize v7 binds transactions to AsyncLocalStorage, and afterCommit
   * hooks run inside that context: without escaping it, every query issued
   * by dispatched listeners (and our own bookkeeping) silently reuses the
   * already-committed transaction and fails with "commit has been called on
   * this transaction". Dispatching through this resource restores a clean
   * context so listener queries run on the pool.
   */
  private readonly dispatchContext = new AsyncResource('outbox-dispatch');

  constructor(
    private readonly emitter: EventEmitter2,
    private readonly outboxEvents: OutboxEventRepository,
  ) {}

  async publish(input: PublishOutboxEventInput): Promise<OutboxEvent> {
    const row = await this.outboxEvents.create(
      {
        eventName: input.eventName,
        aggregateName: input.aggregateName,
        aggregateId: String(input.aggregateId),
        correlationId: input.correlationId ?? null,
        payload: input.payload,
        status: OutboxEventStatus.PENDING,
        occurredAt: new Date(),
      },
      input.transaction ? { transaction: input.transaction } : undefined,
    );

    if (input.transaction) {
      // Never emit against uncommitted state: the row is written in the
      // caller's transaction and dispatched only after it commits. On
      // rollback the hook never fires (and the row was never committed).
      input.transaction.afterCommit(() => {
        this.dispatchContext.runInAsyncScope(() => {
          void this.dispatchRow(row, input.payload);
        });
      });
      return row;
    }

    await this.dispatchRow(row, input.payload);
    return row;
  }

  /**
   * Emit the event and record the outcome on the outbox row. Never rethrows:
   * the relay owns retries, and HTTP callers must not fail because a listener
   * failed. `payload` is the caller's original object (the persisted JSONB
   * copy normalizes Dates to strings; inline delivery keeps today's shape).
   */
  private async dispatchRow(
    row: OutboxEvent,
    payload: Record<string, unknown>,
  ): Promise<void> {
    try {
      await this.emitter.emitAsync(row.eventName, payload);
      await this.outboxEvents.markPublished(row.id);
    } catch (error) {
      const attempts = row.attempts + 1;
      const nextAttemptAt = new Date(
        Date.now() +
          Math.min(BASE_RETRY_DELAY_MS * 2 ** row.attempts, MAX_RETRY_DELAY_MS),
      );
      const failureReason =
        error instanceof Error ? error.message : String(error);
      try {
        await this.outboxEvents.markFailedAttempt(
          row.id,
          failureReason,
          attempts,
          nextAttemptAt,
        );
      } catch (bookkeepingError) {
        // dispatchRow is fire-and-forget from afterCommit — it must never reject.
        this.logger.error(
          `Outbox bookkeeping failed for row ${row.id}: ${
            bookkeepingError instanceof Error
              ? bookkeepingError.message
              : String(bookkeepingError)
          }`,
        );
      }
      this.logger.error(
        `Outbox dispatch failed for ${row.eventName} (row ${row.id}), attempt ${attempts}: ${failureReason}`,
      );
    }
  }
}
