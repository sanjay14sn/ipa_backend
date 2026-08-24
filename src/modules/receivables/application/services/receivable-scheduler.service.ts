import { Injectable, Logger, OnApplicationBootstrap } from "@nestjs/common";
import { Cron } from "@nestjs/schedule";
import { RECEIVABLE_TIME_ZONE } from "../../domain/value-objects/receivable-cycle-policy.value-object";
import { ReceivablePlanService } from "./receivable-plan.service";

@Injectable()
export class ReceivableSchedulerService implements OnApplicationBootstrap {
  private readonly logger = new Logger(ReceivableSchedulerService.name);

  constructor(private readonly plans: ReceivablePlanService) {}

  /**
   * Catch-up run on startup so that any daily windows missed while the process
   * was down (deploys, restarts, prod downtime) are reconciled immediately.
   * `processDaily` evaluates each open plan against "now" — item generation
   * and overdue transitions are idempotent — so running it on every boot in
   * addition to the cron is safe.
   */
  onApplicationBootstrap() {
    void this.runStartupCatchUp();
  }

  private async runStartupCatchUp(): Promise<void> {
    try {
      await this.plans.processDaily(new Date());
      this.logger.log("Startup catch-up receivables run complete");
    } catch (error) {
      this.logger.error(
        "Startup catch-up receivables run failed",
        error instanceof Error ? error.stack : String(error),
      );
    }
  }

  @Cron("0 5 0 * * *", { timeZone: RECEIVABLE_TIME_ZONE })
  async processDailyReceivables() {
    await this.plans.processDaily(new Date());
  }
}
