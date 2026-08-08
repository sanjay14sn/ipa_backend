import { Injectable, Logger } from '@nestjs/common';
import { Transaction } from '@sequelize/core';
import { AgreementLifecycleEvent } from '@shared/events/domain-events.classes';
import { TransactionService } from '@infra/database/transaction.service';
import { AgreementRepository } from '../../infrastructure/repositories/agreement.repository';
import { AgreementsEventEmitter } from '../../events/agreements.emitter';
import { AgreementScopeNamesService } from './agreement-scope-names.service';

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
    private readonly scopeNames: AgreementScopeNamesService,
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
            const names = await this.scopeNames.resolve(
              sp.franchiseId,
              sp.programId,
            );
            await this.emitter.emitAgreementExpired(
              new AgreementLifecycleEvent(
                sp.id,
                sp.kind,
                sp.origin,
                sp.franchiseId,
                sp.franchiseeId,
                sp.programId,
                sp.courseInstructorId,
                undefined,
                undefined,
                undefined,
                undefined,
                undefined,
                undefined,
                names.franchiseName,
                names.programName,
              ),
              t,
            );
            // The scope is free again, so a renewal an admin prepared early can
            // now take it. Promoting inside THIS transaction is what makes the
            // handover seamless — the franchisee never sees a window where the
            // old agreement is dead and the new one has not appeared.
            await this.promoteScheduledRenewal(sp.id, t);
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

  /**
   * DRAFT renewal parked against the just-expired row → APPROVED, i.e. issued
   * for signature. AGREEMENT_ISSUED is emitted HERE rather than when the admin
   * prepared the draft, because that is the event receivables turns into a
   * payable plan — raising one while the predecessor was still live would have
   * billed the franchisee twice over the same period.
   */
  private async promoteScheduledRenewal(
    predecessorId: number,
    t: Transaction,
  ): Promise<void> {
    const renewalId = await this.agreementRepo.findScheduledRenewalId(
      predecessorId,
      { transaction: t },
    );
    if (renewalId == null) return;

    const draft = await this.agreementRepo.findByIdForUpdate(renewalId, {
      transaction: t,
    });
    if (!draft || !draft.isScheduledRenewal) return;

    const approved = await this.agreementRepo.save(draft.approve(0), {
      transaction: t,
    });
    const ap = approved.toProps();
    const names = await this.scopeNames.resolve(ap.franchiseId, ap.programId);
    await this.emitter.emitAgreementIssued(
      new AgreementLifecycleEvent(
        ap.id,
        ap.kind,
        ap.origin,
        ap.franchiseId,
        ap.franchiseeId,
        ap.programId,
        ap.courseInstructorId,
        ap.supersedesId,
        undefined,
        undefined,
        undefined,
        undefined,
        undefined,
        names.franchiseName,
        names.programName,
      ),
      t,
    );
    this.logger.log(
      `Promoted scheduled renewal ${ap.id} for expired agreement ${predecessorId}`,
    );
  }
}
