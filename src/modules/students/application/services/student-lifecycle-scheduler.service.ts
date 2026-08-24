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
  onApplicationBootstrap() {
    void this.runStartupCatchUp();
  }

  private async runStartupCatchUp(): Promise<void> {
    try {
      const result = await this.lifecycle.runDailyInvalidation(new Date());
      this.logger.log(
        `Startup catch-up invalidation complete: ${result.invalidatedCount} student(s) invalidated`,
      );
    } catch (error) {
      this.logger.error(
        "Startup catch-up invalidation failed",
        error instanceof Error ? error.stack : String(error),
      );
    }
    // Independent of the invalidation result: a reminder failure must neither
    // hide the invalidation outcome nor block startup. Note this means a deploy
    // sends digest email at whatever hour it happens; the per-(student,
    // threshold, deadline) claim caps it at one message ever.
    try {
      const reminders = await this.lifecycle.runExpiryReminderSweep(new Date());
      this.logger.log(
        `Startup catch-up expiry reminders complete: ${reminders.digestsEmitted} digest(s) sent`,
      );
    } catch (error) {
      this.logger.error(
        "Startup catch-up expiry reminders failed",
        error instanceof Error ? error.stack : String(error),
      );
    }
  }

  /**
   * Invalidation runs FIRST. The two sets are disjoint by construction
   * (reminders need `daysRemaining >= 0`, invalidation needs a past deadline),
   * but the reminder sweep anchors day counts in IST while the untouched
   * `isDeadlineBeforeRunDate` anchors on local midnight — so at the boundary a
   * student could be past-deadline to one and `daysRemaining === 0` to the
   * other. Invalidating first flips those rows to inactive, and the sweep's
   * fresh candidate load (`status: 'active'`) drops them, so a franchisee can
   * never receive "due today" and "deactivated" the same morning.
   */
  @Cron("0 15 0 * * *", { timeZone: RECEIVABLE_TIME_ZONE })
  async processDailyStudentLifecycle() {
    await this.lifecycle.runDailyInvalidation(new Date());
    await this.lifecycle.runExpiryReminderSweep(new Date());
  }
}
