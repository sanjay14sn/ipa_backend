import { Injectable, Logger, OnApplicationBootstrap } from "@nestjs/common";
import { Cron } from "@nestjs/schedule";
import { RECEIVABLE_TIME_ZONE } from "@receivables/domain/value-objects/receivable-cycle-policy.value-object";
import { StudentLifecycleService } from "./student-lifecycle.service";

@Injectable()
export class StudentLifecycleSchedulerService
  implements OnApplicationBootstrap
{
  private readonly logger = new Logger(StudentLifecycleSchedulerService.name);

  constructor(private readonly lifecycle: StudentLifecycleService) {}

  /**
   * Catch-up run on startup so that any daily windows missed while the process
   * was down (deploys, restarts, prod downtime) are reconciled immediately.
   * The invalidation is idempotent — students already invalidated become
   * inactive and are skipped by the next candidate query — so running it on
   * every boot in addition to the cron is safe.
   */
  async onApplicationBootstrap() {
    try {
      const result = await this.lifecycle.runDailyInvalidation(new Date());
      this.logger.log(
        `Startup catch-up invalidation complete: ${result.invalidatedCount} student(s) invalidated`,
      );
    } catch (error) {
      // Never block application startup on a lifecycle reconciliation failure.
      this.logger.error(
        "Startup catch-up invalidation failed",
        error instanceof Error ? error.stack : String(error),
      );
    }
  }

  @Cron("0 15 0 * * *", { timeZone: RECEIVABLE_TIME_ZONE })
  async processDailyStudentLifecycle() {
    await this.lifecycle.runDailyInvalidation(new Date());
  }
}
