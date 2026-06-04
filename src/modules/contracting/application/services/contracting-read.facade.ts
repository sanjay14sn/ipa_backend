import { Injectable } from "@nestjs/common";
import {
  AgreementStatus,
  CiOperationalStatus,
} from "@shared/enums/domain.enums";
import { ErrorException } from "@shared/errors/error-exception";
import { CIAgreementRepository } from "../../infrastructure/repositories/ci-agreement.repository";
import { AgreementsService } from "./agreements.service";
import { AgreementEntity } from "../../domain/entities/agreement.entity";

/**
 * Map a CI agreement's lifecycle status to the derived operational standing
 * shown to users. "Latest agreement wins": `Valid`→valid, `Expired`→expired,
 * `Void`→void; `Suspended`, in-progress (`Draft`/`Approved`) and "no agreement"
 * (null) all collapse to `void` (not currently in force).
 */
export function mapCiAgreementStatusToOperational(
  status: AgreementStatus | null,
): CiOperationalStatus {
  switch (status) {
    case AgreementStatus.Valid:
      return "valid";
    case AgreementStatus.Expired:
      return "expired";
    default:
      return "void";
  }
}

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
      if (ciAgreement.status !== AgreementStatus.Valid) return false;
      // expiresAt is null before the franchisee signs — not yet valid.
      if (!ciAgreement.expiresAt) return false;
      return asOf <= ciAgreement.expiresAt;
    }

    return this.agreements.isCourseInstructorCurrentlyValid(instructorId, asOf);
  }

  getLatestCiAgreementForInstructor(instructorId: number) {
    return this.agreements.getLatestCiAgreementForInstructor(instructorId);
  }

  /**
   * Derived CI operational standing (valid / expired / void) from the
   * instructor's latest CI agreement. Replaces the old stored
   * `course_instructor.status === Active` flag.
   */
  async getCiOperationalStatus(
    instructorId: number,
  ): Promise<CiOperationalStatus> {
    const latest = await this.ciAgreements.findLatestByInstructor(instructorId);
    return mapCiAgreementStatusToOperational(latest?.status ?? null);
  }

  /** Batch counterpart to {@link getCiOperationalStatus} for list endpoints. */
  async getCiOperationalStatusMap(
    instructorIds: number[],
  ): Promise<Map<number, CiOperationalStatus>> {
    const latestById =
      await this.ciAgreements.findLatestByInstructorIds(instructorIds);
    const out = new Map<number, CiOperationalStatus>();
    for (const id of instructorIds) {
      out.set(
        id,
        mapCiAgreementStatusToOperational(latestById.get(id)?.status ?? null),
      );
    }
    return out;
  }

  countValidAgreementsForFranchise(franchiseId: string): Promise<number> {
    return this.agreements.countValidAgreementsForFranchise(franchiseId);
  }

  /** Count of operational franchises (≥1 Valid non-CI agreement) for dashboards. */
  countOperationalFranchises(franchiseIds?: string[]): Promise<number> {
    return this.agreements.countOperationalFranchises(franchiseIds);
  }

  /**
   * Course-instructor ids whose latest CI agreement is Valid (operational).
   * Used to list/filter "active" CIs server-side and to count them.
   */
  getValidCourseInstructorIds(franchiseIds?: string[]): Promise<number[]> {
    return this.ciAgreements.findInstructorIdsWithValidAgreement(franchiseIds);
  }

  /** Count of course instructors with a (latest) Valid CI agreement, for dashboards. */
  async countOperationalCourseInstructors(
    franchiseIds?: string[],
  ): Promise<number> {
    return (
      await this.ciAgreements.findInstructorIdsWithValidAgreement(franchiseIds)
    ).length;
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
