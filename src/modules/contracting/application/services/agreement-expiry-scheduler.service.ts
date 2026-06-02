import { Injectable, Logger, OnApplicationBootstrap } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { RECEIVABLE_TIME_ZONE } from '@receivables/domain/value-objects/receivable-cycle-policy.value-object';
import { AgreementExpiryService } from './agreement-expiry.service';

@Injectable()
export class AgreementExpirySchedulerService implements OnApplicationBootstrap {
  private readonly logger = new Logger(AgreementExpirySchedulerService.name);

  constructor(private readonly expiry: AgreementExpiryService) {}

  /**
   * Catch-up run on startup reconciles any windows missed while the process
   * was down. The expiry is idempotent — already-Expired rows are skipped by
   * the candidate query — so running on every boot is safe.
   */
  async onApplicationBootstrap() {
    try {
      const result = await this.expiry.runDailyExpiry(new Date());
      this.logger.log(
        `Startup catch-up expiry complete: ${result.agreementsExpired} agreement(s) and ${result.ciAgreementsExpired} CI agreement(s) expired`,
      );
    } catch (error) {
      this.logger.error(
        'Startup catch-up expiry failed',
        error instanceof Error ? error.stack : String(error),
      );
    }
  }

  @Cron('0 20 0 * * *', { timeZone: RECEIVABLE_TIME_ZONE })
  async processDailyAgreementExpiry() {
    await this.expiry.runDailyExpiry(new Date());
  }
}
