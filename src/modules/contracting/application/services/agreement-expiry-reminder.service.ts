import { Injectable, Logger } from '@nestjs/common';
import { AgreementExpiringSoonEvent } from '@shared/events/domain-events.classes';
import { DomainEvent } from '@shared/events/domain-events.enum';
import { EventIdempotencyRepository } from '@shared/events/event-idempotency.repository';
import { TransactionService } from '@infra/database/transaction.service';
import {
  AgreementExpiryReminderRow,
  AgreementRepository,
} from '../../infrastructure/repositories/agreement.repository';
import { AgreementsEventEmitter } from '../../events/agreements.emitter';
import {
  calendarDaysUntil,
  matchingThresholds,
  MAX_AGREEMENT_EXPIRY_REMINDER_DAYS,
} from '../../domain/value-objects/agreement-expiry-reminder-policy.value-object';

export interface AgreementExpiryReminderResult {
  remindersSent: number;
  runAt: Date;
}

const BATCH_SIZE = 200;

/**
 * Daily advance warning for lapsing agreement windows (T-30 / T-7), for every
 * agreement kind. Sibling of AgreementExpiryService and deliberately shaped like
 * it: keyset batches, per-row transaction, per-row failures logged and skipped.
 *
 * Exactly-once comes from a CUMULATIVE window plus an idempotency claim, not
 * from day-equality. Matching `expiresAt <= asOf + 30d` means a run missed to
 * downtime is caught up on the next one (and the bootstrap catch-up works at any
 * hour); the `(threshold, agreementId)` key is what stops the same rung firing
 * twice. Day-equality (`daysRemaining === 30`) would drop the reminder
 * permanently and silently if the process were down on that single day.
 */
@Injectable()
export class AgreementExpiryReminderService {
  private readonly logger = new Logger(AgreementExpiryReminderService.name);

  constructor(
    private readonly agreementRepo: AgreementRepository,
    private readonly emitter: AgreementsEventEmitter,
    private readonly transactions: TransactionService,
    private readonly idempotency: EventIdempotencyRepository,
  ) {}

  async runDailyReminders(
    asOf = new Date(),
  ): Promise<AgreementExpiryReminderResult> {
    const windowEnd = new Date(
      asOf.getTime() + MAX_AGREEMENT_EXPIRY_REMINDER_DAYS * 86_400_000,
    );
    let remindersSent = 0;
    let afterId: number | undefined;

    for (;;) {
      const rows = await this.agreementRepo.findExpiryReminderCandidates(
        asOf,
        windowEnd,
        BATCH_SIZE,
        afterId,
      );
      if (!rows.length) break;
      afterId = rows[rows.length - 1].id;

      for (const row of rows) {
        try {
          const fired = await this.remindOne(row, asOf);
          if (fired != null) remindersSent += 1;
        } catch (e) {
          this.logger.error(
            `Failed expiry reminder for agreement ${row.id}: ${(e as Error).message}`,
          );
        }
      }
    }

    this.logger.log(`Sent ${remindersSent} expiry reminder(s)`);
    return { remindersSent, runAt: asOf };
  }

  /**
   * Claim every rung this row has entered and emit for the most urgent NEWLY
   * claimed one; returns that threshold, or null when nothing was fresh.
   *
   * Claim and publish share one transaction because they are two halves of one
   * exactly-once decision. Claim-commits-without-publish is the dangerous half:
   * the key is permanent while the window is not, so that reminder would be lost
   * forever, silently — the exact failure this feature exists to prevent.
   * `recordOnce` is safe here precisely because it is ON CONFLICT DO NOTHING; a
   * create + catch would poison the transaction with 25P02.
   *
   * (The receivables reminder precedent claims then emits *outside* a
   * transaction. That is the weaker pattern; the divergence is deliberate.)
   */
  private async remindOne(
    row: AgreementExpiryReminderRow,
    asOf: Date,
  ): Promise<number | null> {
    const daysRemaining = calendarDaysUntil(row.expiresAt, asOf);
    // Defensive: the repository's `expiresAt > asOf` bound already excludes
    // these, but a row the expiry pass skipped on lock contention must never be
    // told it is "expiring soon".
    if (daysRemaining < 0) return null;

    const thresholds = matchingThresholds(daysRemaining);
    if (!thresholds.length) return null;

    return this.transactions.run(async (t) => {
      const fresh: number[] = [];
      for (const threshold of thresholds) {
        const isNew = await this.idempotency.recordOnce(
          `${DomainEvent.AGREEMENT_EXPIRING_SOON}:t${threshold}`,
          String(row.id),
          { transaction: t },
        );
        if (isNew) fresh.push(threshold);
      }
      if (!fresh.length) return null;

      // Most urgent wins. A born-late agreement (signed with 5 days of life)
      // enters both rungs at once: it gets ONE "expires in 5 days" notice, and
      // the T-30 key is burned so it can never fire out of order later.
      const thresholdDays = Math.min(...fresh);
      await this.emitter.emitAgreementExpiringSoon(
        new AgreementExpiringSoonEvent(
          row.id,
          row.kind,
          row.franchiseId,
          row.franchiseeId,
          row.programId,
          row.courseInstructorId,
          row.expiresAt.toISOString(),
          daysRemaining,
          thresholdDays,
        ),
        t,
      );
      return thresholdDays;
    });
  }
}
