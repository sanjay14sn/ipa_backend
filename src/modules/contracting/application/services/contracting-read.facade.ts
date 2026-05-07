import { Injectable } from '@nestjs/common';
import { CIAgreementStatus } from '@shared/enums/domain.enums';
import { CIAgreementRepository } from '../../infrastructure/repositories/ci-agreement.repository';
import { AgreementsService } from './agreements.service';

@Injectable()
export class ContractingReadFacade {
  constructor(
    private readonly agreements: AgreementsService,
    private readonly ciAgreements: CIAgreementRepository,
  ) {}

  async isCourseInstructorCurrentlyValid(instructorId: number, asOf: Date = new Date()) {
    const ciAgreement = await this.ciAgreements.findLatestByInstructor(instructorId);
    if (ciAgreement) {
      if (ciAgreement.status !== CIAgreementStatus.Signed) return false;
      if (!ciAgreement.validFrom || !ciAgreement.validUntil) return false;
      const day = this.toDateOnly(asOf);
      return ciAgreement.validFrom <= day && day <= ciAgreement.validUntil;
    }

    return this.agreements.isCourseInstructorCurrentlyValid(instructorId, asOf);
  }

  getLatestCiAgreementForInstructor(instructorId: number) {
    return this.agreements.getLatestCiAgreementForInstructor(instructorId);
  }

  private toDateOnly(date: Date) {
    const year = date.getFullYear();
    const month = String(date.getMonth() + 1).padStart(2, '0');
    const day = String(date.getDate()).padStart(2, '0');
    return `${year}-${month}-${day}`;
  }
}
