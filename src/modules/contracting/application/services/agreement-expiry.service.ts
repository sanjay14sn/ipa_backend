import { Injectable, Logger } from '@nestjs/common';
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
  ) {}

  async runDailyExpiry(asOf = new Date()): Promise<AgreementExpiryResult> {
    const [agreementIds, ciAgreementIds] = await Promise.all([
      this.agreementRepo.findExpiryCandidates(asOf),
      this.ciAgreementRepo.findExpiryCandidates(asOf),
    ]);

    await Promise.all([
      this.agreementRepo.bulkExpire(agreementIds),
      this.ciAgreementRepo.bulkExpire(ciAgreementIds),
    ]);

    this.logger.log(
      `Expired ${agreementIds.length} agreement(s) and ${ciAgreementIds.length} CI agreement(s)`,
    );

    return {
      agreementsExpired: agreementIds.length,
      ciAgreementsExpired: ciAgreementIds.length,
      runAt: asOf,
    };
  }
}
