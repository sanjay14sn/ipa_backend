import type { AgreementProps } from '@contracting/domain/entities/agreement.entity';

/** Cross-module read API for agreements (implemented by {@link AgreementReadFacade}). */
export interface IAgreementsReadFacade {
  hasDraftWithTerms(
    franchiseId: string,
    programId: number,
  ): Promise<boolean>;
  getLatestDraftForFranchise(
    franchiseId: string,
  ): Promise<AgreementProps | null>;
  listAgreementsByFranchiseIds(
    franchiseIds: string[],
  ): Promise<AgreementProps[]>;
  listPendingForFranchisee(
    franchiseId: string,
    franchiseeId: number,
  ): Promise<AgreementProps[]>;
  getLatestSignedForFranchiseProgram(
    franchiseId: string,
    programId: number,
  ): Promise<AgreementProps | null>;
  getAgreementForPayment(
    agreementId: number,
    franchiseeId: number,
  ): Promise<AgreementProps | null>;
}
