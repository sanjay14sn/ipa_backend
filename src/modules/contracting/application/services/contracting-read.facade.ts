import { Injectable } from "@nestjs/common";
import { CIAgreementStatus } from "@shared/enums/domain.enums";
import { ErrorException } from "@shared/errors/error-exception";
import { CIAgreementRepository } from "../../infrastructure/repositories/ci-agreement.repository";
import { AgreementsService } from "./agreements.service";
import { AgreementEntity } from "../../domain/entities/agreement.entity";

@Injectable()
export class ContractingReadFacade {
  constructor(
    private readonly agreements: AgreementsService,
    private readonly ciAgreements: CIAgreementRepository,
  ) {}

  async isCourseInstructorCurrentlyValid(
    instructorId: number,
    asOf: Date = new Date(),
  ) {
    const ciAgreement =
      await this.ciAgreements.findLatestByInstructor(instructorId);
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

  getAgreementForPayment(agreementId: number, franchiseeId: number) {
    return this.agreements.getAgreementForPayment(agreementId, franchiseeId);
  }

  async requireSignedAgreementForPayment(
    agreementId: number,
    franchiseeId: number,
  ) {
    const props = await this.agreements.getAgreementForPayment(
      agreementId,
      franchiseeId,
    );
    if (!props) throw new ErrorException("NOT_FOUND", "Agreement not found");
    AgreementEntity.reconstitute(props).assertSignedForPayment();
    return props;
  }

  async requireSignedAgreementForReceivableItemPayment(
    agreementId: number,
    franchiseeId: number,
  ) {
    const props = await this.agreements.getAgreementForPayment(
      agreementId,
      franchiseeId,
    );
    if (!props) throw new ErrorException("NOT_FOUND", "Agreement not found");
    AgreementEntity.reconstitute(props).assertSignedForReceivableItemPayment();
    return props;
  }

  getSignedAgreementsDescForFranchise(franchiseId: string) {
    return this.agreements.getSignedAgreementsDescForFranchise(franchiseId);
  }

  getLatestSignedForFranchiseProgram(franchiseId: string, programId: number) {
    return this.agreements.getLatestSignedForFranchiseProgram(
      franchiseId,
      programId,
    );
  }

  /** Translate the UI's "active agreement" into a programId filter for list endpoints. */
  resolveProgramIdForFranchise(franchiseId: string, agreementId: number) {
    return this.agreements.resolveProgramIdForFranchise(
      franchiseId,
      agreementId,
    );
  }

  /** Validate-or-resolve helper for list endpoints during the agreementId→programId migration. */
  resolveProgramScopeForFranchise(
    franchiseId: string,
    input: { programId?: number | null; agreementId?: number | null },
  ) {
    return this.agreements.resolveProgramScopeForFranchise(franchiseId, input);
  }

  assertProgramAccessForFranchise(franchiseId: string, programId: number) {
    return this.agreements.assertProgramAccessForFranchise(
      franchiseId,
      programId,
    );
  }

  listAgreementsByFranchiseIds(franchiseIds: string[]) {
    return this.agreements.listAgreementsByFranchiseIds(franchiseIds);
  }

  listPendingAgreementsForFranchisee(
    franchiseId: string,
    franchiseeId: number,
  ) {
    return this.agreements.listPendingAgreementsForFranchisee(
      franchiseId,
      franchiseeId,
    );
  }

  findLatestDraftPropsForFranchise(franchiseId: string) {
    return this.agreements.findLatestDraftPropsForFranchise(franchiseId);
  }

  findLatestDraftPropsForFranchiseProgram(
    franchiseId: string,
    programId: number,
  ) {
    return this.agreements.findLatestDraftPropsForFranchiseProgram(
      franchiseId,
      programId,
    );
  }

  /** System-internal read — no admin scope check (caller is a trusted listener, not an HTTP endpoint). */
  getAgreementById(agreementId: number) {
    return this.agreements.getAgreementForAdmin(agreementId);
  }

  /**
   * Returns the latest NEW_FRANCHISE agreement (any status) — drives the
   * operational-access guard. Post-refactor the agreement's status is the
   * authoritative signal for whether the franchisee can use the portal:
   * `Approved` = onboarding in progress (sign/pay required); `Valid` = in
   * force; anything else handled per-case.
   */
  getMainAgreementForFranchise(franchiseId: string) {
    return this.agreements.getMainAgreementForFranchise(franchiseId);
  }

  private toDateOnly(date: Date) {
    const year = date.getFullYear();
    const month = String(date.getMonth() + 1).padStart(2, "0");
    const day = String(date.getDate()).padStart(2, "0");
    return `${year}-${month}-${day}`;
  }
}
