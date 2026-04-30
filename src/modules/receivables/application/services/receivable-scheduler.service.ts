import { Injectable } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { RECEIVABLE_TIME_ZONE } from '../../domain/value-objects/receivable-cycle-policy.value-object';
import { ReceivablePlanService } from './receivable-plan.service';

@Injectable()
export class ReceivableSchedulerService {
  constructor(private readonly plans: ReceivablePlanService) {}

  @Cron('0 5 0 * * *', { timeZone: RECEIVABLE_TIME_ZONE })
  async processDailyReceivables() {
    await this.plans.processDaily(new Date());
  }
}

