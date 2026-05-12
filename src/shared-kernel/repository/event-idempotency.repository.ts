import { Injectable } from '@nestjs/common';
import { EventIdempotencyRecord } from '../events/event-idempotency-record.model';

@Injectable()
export class EventIdempotencyRepository {
  async recordOnce(eventType: string, aggregateId: string): Promise<boolean> {
    try {
      await EventIdempotencyRecord.create({ eventType, aggregateId } as any);
      return true;
    } catch (error: any) {
      if (error?.name === 'SequelizeUniqueConstraintError') {
        return false;
      }
      throw error;
    }
  }
}
