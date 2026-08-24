import { Injectable, Logger, OnApplicationBootstrap } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { RECEIVABLE_TIME_ZONE } from '@receivables/domain/value-objects/receivable-cycle-policy.value-object';
import { AgreementExpiryService } from './agreement-expiry.service';
import { AgreementExpiryReminderService } from './agreement-expiry-reminder.service';

@Injectable()
export class AgreementExpirySchedulerService implements OnApplicationBootstrap {
  private readonly logger = new Logger(AgreementExpirySchedulerService.name);

  constructor(
    private readonly expiry: AgreementExpiryService,
    private readonly reminders: AgreementExpiryReminderService,
  ) {}

  /**
   * Catch-up run on startup reconciles any windows missed while the process
   * was down. Both passes are idempotent — already-Expired rows are skipped by
   * the candidate query, and reminders are gated by a permanent idempotency
   * claim — so running on every boot is safe.
   *
   * Note this means a deploy now sends reminder EMAIL at whatever hour it
   * happens, including 3am. The claim caps it at one message per agreement per
   * rung ever, so it is harmless, but it is a consequence worth knowing.
   */
  onApplicationBootstrap() {
    void this.runStartupCatchUp();
  }

  private async runStartupCatchUp(): Promise<void> {
    try {
      await this.runDailyPass(new Date());
    } catch (error) {
      this.logger.error(
        'Startup catch-up expiry failed',
        error instanceof Error ? error.stack : String(error),
      );
    }
  }

  @Cron('0 20 0 * * *', { timeZone: RECEIVABLE_TIME_ZONE })
  async processDailyAgreementExpiry() {
    await this.runDailyPass(new Date());
  }

  /**
   * Expiry runs FIRST, and the order is load-bearing: a window that lapses
   * today must leave the live status set before the reminder pass reads it.
   * Reverse them and a franchisee could receive "expires today" and "has
   * expired" within the same minute.
   *
   * One `asOf` for both passes so they agree on what "today" means. Reminder
   * failures must not swallow the expiry outcome, hence the separate catch.
   */
  private async runDailyPass(asOf: Date): Promise<void> {
    const expired = await this.expiry.runDailyExpiry(asOf);
    this.logger.log(
      `Daily expiry complete: ${expired.agreementsExpired} agreement(s) expired`,
    );
    try {
      const reminded = await this.reminders.runDailyReminders(asOf);
      this.logger.log(
        `Daily expiry reminders complete: ${reminded.remindersSent} reminder(s) sent`,
      );
    } catch (error) {
      this.logger.error(
        'Daily expiry reminder pass failed',
        error instanceof Error ? error.stack : String(error),
      );
    }
  }
}
