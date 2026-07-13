import { Injectable, Logger } from '@nestjs/common';
import { AgreementLifecycleEvent } from '@shared/events/domain-events.classes';
import { TransactionService } from '@infra/database/transaction.service';
import { AgreementRepository } from '../../infrastructure/repositories/agreement.repository';
import { AgreementsEventEmitter } from '../../events/agreements.emitter';

export interface AgreementExpiryResult {
  agreementsExpired: number;
  runAt: Date;
}

const BATCH_SIZE = 200;

/**
 * Entity-driven daily expiry for every agreement kind. Candidates are live
 * rows whose derived window lapsed (expiresAt is only set at the fully-signed
 * moment, so APPROVED candidates are by construction signed-but-unpaid).
 * Each row flips in its own transaction — lock → re-check via entity.expire()
 * → save → durable AGREEMENT_EXPIRED in the same transaction — so a flip can
 * never commit without its event or vice versa. Row failures log + skip.
 * Bootstrap re-runs are naturally idempotent (EXPIRED rows never re-match).
 */
@Injectable()
export class AgreementExpiryService {
  private readonly logger = new Logger(AgreementExpiryService.name);

  constructor(
    private readonly agreementRepo: AgreementRepository,
    private readonly emitter: AgreementsEventEmitter,
    private readonly transactions: TransactionService,
  ) {}

  async runDailyExpiry(asOf = new Date()): Promise<AgreementExpiryResult> {
    let expired = 0;
    let afterId: number | undefined;

    for (;;) {
      const ids = await this.agreementRepo.findExpiryCandidateIds(
        asOf,
        BATCH_SIZE,
        afterId,
      );
      if (!ids.length) break;
      afterId = ids[ids.length - 1];

      for (const id of ids) {
        try {
          const flipped = await this.transactions.run(async (t) => {
            const entity = await this.agreementRepo.findByIdForUpdate(id, {
              transaction: t,
            });
            if (!entity) return false;
            const p = entity.toProps();
            if (!p.expiresAt || p.expiresAt > asOf) return false; // re-check under lock
            const saved = await this.agreementRepo.save(entity.expire(), {
              transaction: t,
            });
            const sp = saved.toProps();
            await this.emitter.emitAgreementExpired(
              new AgreementLifecycleEvent(
                sp.id,
                sp.kind,
                sp.origin,
                sp.franchiseId,
                sp.franchiseeId,
                sp.programId,
                sp.courseInstructorId,
              ),
              t,
            );
            return true;
          });
          if (flipped) expired += 1;
        } catch (e) {
          this.logger.error(
            `Failed to expire agreement ${id}: ${(e as Error).message}`,
          );
        }
      }
    }

    this.logger.log(`Expired ${expired} agreement(s)`);
    return { agreementsExpired: expired, runAt: asOf };
  }
}
