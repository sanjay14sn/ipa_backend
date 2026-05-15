import { Injectable } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { RECEIVABLE_TIME_ZONE } from '@receivables/domain/value-objects/receivable-cycle-policy.value-object';
import { StudentLifecycleService } from './student-lifecycle.service';

@Injectable()
export class StudentLifecycleSchedulerService {
  constructor(private readonly lifecycle: StudentLifecycleService) {}

  @Cron('0 15 0 * * *', { timeZone: RECEIVABLE_TIME_ZONE })
  async processDailyStudentLifecycle() {
    await this.lifecycle.runDailyInvalidation(new Date());
  }
}
