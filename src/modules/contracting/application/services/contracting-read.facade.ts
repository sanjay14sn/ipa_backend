import { Injectable } from "@nestjs/common";
import {
  AgreementStatus,
  CiOperationalStatus,
} from "@shared/enums/domain.enums";
import { ErrorException } from "@shared/errors/error-exception";
import { AgreementRepository } from "../../infrastructure/repositories/agreement.repository";
import { AgreementsService } from "./agreements.service";
import { AgreementEntity } from "../../domain/entities/agreement.entity";
import {
  CIAgreementDetailView,
  CiAgreementViewService,
} from "./ci-agreement-view.service";

/**
 * Map a CI agreement's lifecycle status to the derived operational standing
 * shown to users. "Latest agreement wins": `ACTIVE`→valid, `EXPIRED`→expired;
 * `SUSPENDED`, in-progress (`APPROVED`), terminal (`VOID`/`SUPERSEDED`) and
 * "no agreement" all collapse to `void` (not currently in force).
 */
export function mapCiAgreementStatusToOperational(
  status: AgreementStatus | null,
): CiOperationalStatus {
  switch (status) {
    case AgreementStatus.Active:
      return "valid";
    case AgreementStatus.Expired:
      return "expired";
    default:
      return "void";
  }
}

/**
 * THE cross-context read port for agreements (rulebook rule 5). Other
 * contexts inject this — never AgreementsService or the repository.
 */
@Injectable()
export class ContractingReadFacade {
  constructor(
    private readonly agreements: AgreementsService,
    private readonly agreementRepo: AgreementRepository,
    private readonly ciViews: CiAgreementViewService,
  ) {}

  // ── current-agreement resolvers ────────────────────────────────────────────

  /**
   * The deterministic current-ACTIVE agreement for a (franchise, program) —
   * unique by index. Students stamp enrolledAgreementId from it; order
   * pricing reads terms from it.
   */
  getCurrentActiveAgreementForProgram(franchiseId: string, programId: number) {
    return this.agreements.getCurrentActiveAgreementForProgram(
      franchiseId,
      programId,
    );
  }

  /** Kept name, invariant-backed semantics (= current ACTIVE row for the pair). */
  getLatestSignedForFranchiseProgram(franchiseId: string, programId: number) {
    return this.agreements.getLatestSignedForFranchiseProgram(
      franchiseId,
      programId,
    );
  }

  /**
   * Latest FRANCHISE-kind agreement (any status) — drives the
   * operational-access guard: `APPROVED` = onboarding in progress (sign/pay
   * required); `ACTIVE` = in force; anything else handled per-case.
   */
  getMainAgreementForFranchise(franchiseId: string) {
    return this.agreements.getMainAgreementForFranchise(franchiseId);
  }

  /** True when an open FRANCHISE/PROGRAM agreement covers the pair (request-blocking). */
  hasActiveAgreementForProgram(franchiseId: string, programId: number) {
    return this.agreements.hasActiveAgreementForProgram(franchiseId, programId);
  }

  getAgreementStatusesByIds(agreementIds: number[]) {
    return this.agreements.getAgreementStatusesByIds(agreementIds);
  }

  /** Bulk full-record lookup keyed by id (party resolution for plans/events). */
  getAgreementRecordsByIds(agreementIds: number[]) {
    return this.agreements.getAgreementRecordsByIds(agreementIds);
  }

  // ── program-scope validation ───────────────────────────────────────────────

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

  // ── billing guards ─────────────────────────────────────────────────────────

  getAgreementForPayment(agreementId: number, franchiseeId: number) {
    return this.agreements.getAgreementForPayment(agreementId, franchiseeId);
  }

  async requireSignedAgreementForPayment(
    agreementId: number,
    franchiseeId: number,
  ) {
    const record = await this.agreements.getAgreementForPayment(
      agreementId,
      franchiseeId,
    );
    if (!record) throw new ErrorException("NOT_FOUND", "Agreement not found");
    const entity = await this.agreementRepo.findEntityByIdForFranchisee(
      agreementId,
      franchiseeId,
    );
    entity!.assertSignedForPayment();
    return record;
  }

  async requireSignedAgreementForReceivableItemPayment(
    agreementId: number,
    franchiseeId: number,
  ) {
    const record = await this.agreements.getAgreementForPayment(
      agreementId,
      franchiseeId,
    );
    if (!record) throw new ErrorException("NOT_FOUND", "Agreement not found");
    const entity = await this.agreementRepo.findEntityByIdForFranchisee(
      agreementId,
      franchiseeId,
    );
    entity!.assertSignedForReceivableItemPayment();
    return record;
  }

  // ── system-internal reads ──────────────────────────────────────────────────

  /** No admin scope check (caller is a trusted listener, not an HTTP endpoint). */
  getAgreementById(agreementId: number) {
    return this.agreements.getAgreementById(agreementId);
  }

  // ── franchise-network profile/list reads ───────────────────────────────────

  getSignedAgreementsDescForFranchise(franchiseId: string) {
    return this.agreements.getSignedAgreementsDescForFranchise(franchiseId);
  }

  listAgreementsByFranchiseIds(franchiseIds: string[]) {
    return this.agreements.listAgreementsByFranchiseIds(franchiseIds);
  }

  listPendingAgreementsForFranchisee(franchiseId: string, franchiseeId: number) {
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

  /** Count of the franchise's in-force agreements (kept name; counts ACTIVE). */
  countValidAgreementsForFranchise(franchiseId: string): Promise<number> {
    return this.agreements.countValidAgreementsForFranchise(franchiseId);
  }

  /** Count of operational franchises (≥1 ACTIVE non-CI agreement) for dashboards. */
  countOperationalFranchises(franchiseIds?: string[]): Promise<number> {
    return this.agreements.countOperationalFranchises(franchiseIds);
  }

  // ── CI standing ────────────────────────────────────────────────────────────

  async isCourseInstructorCurrentlyValid(
    instructorId: number,
    asOf: Date = new Date(),
  ): Promise<boolean> {
    return this.agreements.isCourseInstructorCurrentlyValid(instructorId, asOf);
  }

  /** The instructor's latest CI agreement as a flat record (any status). */
  getCurrentCiAgreementForInstructor(instructorId: number) {
    return this.agreements.getCurrentCiAgreementForInstructor(instructorId);
  }

  /** The FE-facing CI agreement detail view (phase + party booleans). */
  getCiAgreementDetailByInstructor(
    instructorId: number,
  ): Promise<CIAgreementDetailView | null> {
    return this.ciViews.getForInstructor(instructorId);
  }

  /**
   * Derived CI operational standing (valid / expired / void) from the
   * instructor's latest CI agreement.
   */
  async getCiOperationalStatus(
    instructorId: number,
  ): Promise<CiOperationalStatus> {
    const latest = await this.agreementRepo.findLatestByInstructor(instructorId);
    return mapCiAgreementStatusToOperational(latest?.status ?? null);
  }

  /** Batch counterpart to {@link getCiOperationalStatus} for list endpoints. */
  async getCiOperationalStatusMap(
    instructorIds: number[],
  ): Promise<Map<number, CiOperationalStatus>> {
    const latestById =
      await this.agreementRepo.findLatestByInstructorIds(instructorIds);
    const out = new Map<number, CiOperationalStatus>();
    for (const id of instructorIds) {
      out.set(
        id,
        mapCiAgreementStatusToOperational(latestById.get(id)?.status ?? null),
      );
    }
    return out;
  }

  /** Course-instructor ids whose current CI agreement is ACTIVE and unexpired. */
  getValidCourseInstructorIds(franchiseIds?: string[]): Promise<number[]> {
    return this.agreementRepo.findInstructorIdsWithCurrentActive(franchiseIds);
  }

  /** Count of course instructors with a live CI agreement, for dashboards. */
  async countOperationalCourseInstructors(
    franchiseIds?: string[],
  ): Promise<number> {
    return (
      await this.agreementRepo.findInstructorIdsWithCurrentActive(franchiseIds)
    ).length;
  }
}

// Re-export the entity type for guard consumers that reconstitute records.
export { AgreementEntity };
