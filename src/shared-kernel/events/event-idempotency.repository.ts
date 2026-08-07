import { Injectable } from '@nestjs/common';
import { Transaction } from '@sequelize/core';
import { EventIdempotencyRecord } from '../events/event-idempotency-record.model';

@Injectable()
export class EventIdempotencyRepository {
  /**
   * Insert-ignore (ON CONFLICT DO NOTHING): true when this call inserted the
   * record, false when it already existed. Safe inside a caller's transaction —
   * a conflict does not abort it (unlike create + catch, which poisons a
   * Postgres transaction with 25P02).
   */
  async recordOnce(
    eventType: string,
    aggregateId: string,
    options?: { transaction?: Transaction },
  ): Promise<boolean> {
    const rows = await EventIdempotencyRecord.bulkCreate(
      [{ eventType, aggregateId } as any],
      {
        ignoreDuplicates: true,
        ...(options?.transaction ? { transaction: options.transaction } : {}),
      },
    );
    // On conflict, Postgres RETURNING yields no row, so the built instance
    // never receives a DB-assigned id (verified against @sequelize/core v7).
    return rows.length === 1 && rows[0].id != null;
  }

  async has(eventType: string, aggregateId: string): Promise<boolean> {
    const row = await EventIdempotencyRecord.findOne({
      where: { eventType, aggregateId },
    });
    return row != null;
  }
}
