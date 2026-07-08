import { Injectable } from '@nestjs/common';
import { Op, Transaction } from '@sequelize/core';
import { OutboxEventStatus } from '../enums/domain.enums';
import { OutboxEvent } from '../events/outbox-event.model';

export type CreateOutboxEventData = {
  eventName: string;
  aggregateName: string;
  aggregateId: string;
  correlationId: string | null;
  payload: Record<string, unknown>;
  status: OutboxEventStatus;
  occurredAt: Date;
};

/** Relay gives up after this many delivery attempts (row becomes EXHAUSTED). */
const MAX_ATTEMPTS = 8;
/** findDue skips rows younger than this — they are still owned by the inline dispatch. */
const MIN_ROW_AGE_MS = 30_000;

@Injectable()
export class OutboxEventRepository {
  async create(
    data: CreateOutboxEventData,
    options?: { transaction?: Transaction },
  ): Promise<OutboxEvent> {
    return OutboxEvent.create(
      data as any,
      options?.transaction ? { transaction: options.transaction } : undefined,
    );
  }

  async markPublished(id: number): Promise<void> {
    await OutboxEvent.update(
      {
        status: OutboxEventStatus.PUBLISHED,
        publishedAt: new Date(),
        failureReason: null,
      } as any,
      { where: { id } },
    );
  }

  async markFailedAttempt(
    id: number,
    failureReason: string,
    attempts: number,
    nextAttemptAt: Date,
  ): Promise<void> {
    await OutboxEvent.update(
      {
        status: OutboxEventStatus.FAILED,
        failureReason,
        attempts,
        nextAttemptAt,
      } as any,
      { where: { id } },
    );
  }

  async markExhausted(id: number, failureReason: string): Promise<void> {
    await OutboxEvent.update(
      { status: OutboxEventStatus.EXHAUSTED, failureReason } as any,
      { where: { id } },
    );
  }

  async findDue(limit: number): Promise<OutboxEvent[]> {
    const now = new Date();
    return OutboxEvent.findAll({
      where: {
        status: {
          [Op.in]: [OutboxEventStatus.PENDING, OutboxEventStatus.FAILED],
        },
        [Op.or]: [{ nextAttemptAt: null }, { nextAttemptAt: { [Op.lte]: now } }],
        attempts: { [Op.lt]: MAX_ATTEMPTS },
        createdAt: { [Op.lt]: new Date(now.getTime() - MIN_ROW_AGE_MS) },
      } as any,
      order: [['id', 'ASC']],
      limit,
    });
  }
}
