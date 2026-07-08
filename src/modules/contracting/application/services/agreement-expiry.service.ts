import { Injectable, Logger } from '@nestjs/common';
import { DomainEvent } from '@shared/events/domain-events.enum';
import {
  AgreementExpiredEvent,
  CiAgreementExpiredEvent,
} from '@shared/events/domain-events.classes';
import { OutboxPublisherService } from '@shared/events/outbox-publisher.service';
import { AgreementRepository } from '../../infrastructure/repositories/agreement.repository';
import { CIAgreementRepository } from '../../infrastructure/repositories/ci-agreement.repository';

export interface AgreementExpiryResult {
  agreementsExpired: number;
  ciAgreementsExpired: number;
  runAt: Date;
}

@Injectable()
export class AgreementExpiryService {
  private readonly logger = new Logger(AgreementExpiryService.name);

  constructor(
    private readonly agreementRepo: AgreementRepository,
    private readonly ciAgreementRepo: CIAgreementRepository,
    private readonly outbox: OutboxPublisherService,
  ) {}

  async runDailyExpiry(asOf = new Date()): Promise<AgreementExpiryResult> {
    const [agreements, ciAgreements] = await Promise.all([
      this.agreementRepo.findExpiryCandidates(asOf),
      this.ciAgreementRepo.findExpiryCandidates(asOf),
    ]);

    await Promise.all([
      this.agreementRepo.bulkExpire(agreements.map((a) => a.id)),
      this.ciAgreementRepo.bulkExpire(ciAgreements.map((a) => a.id)),
    ]);

    // Expiry was previously silent for everyone (audit F31): publish one
    // durable event per expired row so notifications reach the franchisee and
    // admins. Bootstrap re-runs are naturally idempotent — already-Expired
    // rows are never candidates, so no re-publish can occur.
    for (const a of agreements) {
      await this.outbox.publish({
        eventName: DomainEvent.AGREEMENT_EXPIRED,
        aggregateName: 'agreement',
        aggregateId: a.id,
        payload: new AgreementExpiredEvent(
          a.id,
          a.franchiseId,
          a.franchiseeId,
          a.programId,
        ) as unknown as Record<string, unknown>,
      });
    }
    for (const a of ciAgreements) {
      await this.outbox.publish({
        eventName: DomainEvent.CI_AGREEMENT_EXPIRED,
        aggregateName: 'ci-agreement',
        aggregateId: a.id,
        payload: new CiAgreementExpiredEvent(
          a.id,
          a.courseInstructorId,
          a.franchiseId,
        ) as unknown as Record<string, unknown>,
      });
    }

    this.logger.log(
      `Expired ${agreements.length} agreement(s) and ${ciAgreements.length} CI agreement(s)`,
    );

    return {
      agreementsExpired: agreements.length,
      ciAgreementsExpired: ciAgreements.length,
      runAt: asOf,
    };
  }
}
