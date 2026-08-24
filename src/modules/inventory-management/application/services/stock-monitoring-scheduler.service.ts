import { Injectable, Logger, OnApplicationBootstrap } from "@nestjs/common";
import { Cron } from "@nestjs/schedule";
import { RECEIVABLE_TIME_ZONE } from "@receivables/domain/value-objects/receivable-cycle-policy.value-object";
import { RunStockMonitoringService } from "./run-stock-monitoring.service";

/**
 * Daily low-stock sweep (audit F26: RunStockMonitoringService had zero
 * callers, so the entire replenishment chain was unreachable). Daily is the
 * right cadence — replenishment lead times are days — and 00:25 IST slots
 * after the existing 00:05/00:15/00:20 nightly crons.
 */
@Injectable()
export class StockMonitoringSchedulerService implements OnApplicationBootstrap {
  private readonly logger = new Logger(StockMonitoringSchedulerService.name);
  private running = false;

  constructor(private readonly monitoring: RunStockMonitoringService) {}

  /**
   * Catch-up run on startup reconciles windows missed while the process was
   * down. Safe to repeat: an open replenishment DRAFT for the same
   * supplier+item dedupes downstream (silent early-return — deliberate, a
   * daily re-notify for a known-open draft would spam admins).
   */
  onApplicationBootstrap() {
    // Defer so HTTP listeners come up before the daily sweep (can take ~1 min).
    void this.runStartupCatchUp();
  }

  private async runStartupCatchUp(): Promise<void> {
    try {
      const triggered = await this.runOnce();
      this.logger.log(
        `Startup catch-up stock monitoring complete: ${triggered} low-stock signal(s)`,
      );
    } catch (error) {
      this.logger.error(
        "Startup catch-up stock monitoring failed",
        error instanceof Error ? error.stack : String(error),
      );
    }
  }

  @Cron("0 25 0 * * *", { timeZone: RECEIVABLE_TIME_ZONE })
  async processDailyStockMonitoring() {
    await this.runOnce();
  }

  private async runOnce(): Promise<number> {
    if (this.running) return 0;
    this.running = true;
    try {
      const triggered = await this.monitoring.execute();
      return triggered.length;
    } finally {
      this.running = false;
    }
  }
}
