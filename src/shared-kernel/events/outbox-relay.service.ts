import { Injectable, Logger, OnApplicationBootstrap } from '@nestjs/common';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { Cron, CronExpression } from '@nestjs/schedule';
import { OutboxEventRepository } from '../events/outbox-event.repository';
import { DomainEvent } from './domain-events.enum';
import { OutboxEventExhaustedEvent } from './domain-events.classes';
import { OutboxEvent } from './outbox-event.model';

/** Rows redelivered per tick. */
const BATCH_SIZE = 50;
/** Delivery ceiling — a row failing this many times becomes EXHAUSTED. */
const MAX_ATTEMPTS = 8;
/** First retry delay; doubles per attempt (30s, 60s, 120s, …). */
const BASE_RETRY_DELAY_MS = 30_000;
/** Backoff ceiling. */
const MAX_RETRY_DELAY_MS = 3_600_000;

/**
 * Redelivers outbox rows the inline dispatch could not complete (listener
 * threw, or the process died between commit and emit). The publisher never
 * retries — this relay owns all retries and the EXHAUSTED terminal state.
 */
@Injectable()
export class OutboxRelayService implements OnApplicationBootstrap {
  private readonly logger = new Logger(OutboxRelayService.name);
  private running = false;

  constructor(
    private readonly outboxEvents: OutboxEventRepository,
    private readonly emitter: EventEmitter2,
  ) {}

  /**
   * Catch-up run on startup redelivers anything left PENDING/FAILED while the
   * process was down. Redelivery is safe — listeners guard with idempotency
   * records or natural status re-checks — so running on every boot is fine.
   */
  onApplicationBootstrap() {
    void this.runStartupCatchUp();
  }

  private async runStartupCatchUp(): Promise<void> {
    try {
      await this.tick();
    } catch (error) {
      this.logger.error(
        'Startup outbox relay catch-up failed',
        error instanceof Error ? error.stack : String(error),
      );
    }
  }

  @Cron(CronExpression.EVERY_MINUTE)
  async relayDueEvents() {
    await this.tick();
  }

  private async tick(): Promise<void> {
    if (this.running) {
      this.logger.debug(
        'Outbox relay tick skipped: previous run still in progress',
      );
      return;
    }
    this.running = true;
    try {
      const due = await this.outboxEvents.findDue(BATCH_SIZE);
      // Sequential on purpose: preserves per-row id order and avoids
      // stampeding listeners after an outage backlog.
      for (const row of due) {
        await this.dispatchRow(row);
      }
    } finally {
      this.running = false;
    }
  }

  private async dispatchRow(row: OutboxEvent): Promise<void> {
    try {
      // row.payload is the JSONB-persisted copy, not the original event
      // instance — Dates arrive as ISO strings. Consumers are id-based and
      // tolerate the normalized shape.
      await this.emitter.emitAsync(row.eventName, row.payload);
      await this.outboxEvents.markPublished(row.id);
    } catch (error) {
      const failureReason =
        error instanceof Error ? error.message : String(error);
      const attempts = row.attempts + 1;
      if (attempts >= MAX_ATTEMPTS) {
        await this.outboxEvents.markExhausted(row.id, failureReason);
        this.logger.error(
          `Outbox event ${row.id} (${row.eventName}) exhausted after ${attempts} attempts: ${failureReason}`,
        );
        // Fire-and-forget admin alert. Deliberately a bare emit: the alert
        // must never ride the outbox it is alerting about.
        this.emitter
          .emitAsync(
            DomainEvent.OUTBOX_EVENT_EXHAUSTED,
            new OutboxEventExhaustedEvent(
              row.id,
              row.eventName,
              row.aggregateId,
              failureReason,
            ),
          )
          .catch((alertError) =>
            this.logger.error(
              `Failed to emit exhausted alert for outbox event ${row.id}: ${
                alertError instanceof Error
                  ? alertError.message
                  : String(alertError)
              }`,
            ),
          );
      } else {
        const nextAttemptAt = new Date(
          Date.now() +
            Math.min(
              BASE_RETRY_DELAY_MS * 2 ** row.attempts,
              MAX_RETRY_DELAY_MS,
            ),
        );
        await this.outboxEvents.markFailedAttempt(
          row.id,
          failureReason,
          attempts,
          nextAttemptAt,
        );
        this.logger.warn(
          `Outbox redelivery failed for ${row.eventName} (row ${row.id}), attempt ${attempts}: ${failureReason}`,
        );
      }
    }
  }
}
