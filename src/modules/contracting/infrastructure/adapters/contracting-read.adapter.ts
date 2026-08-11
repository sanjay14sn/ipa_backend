import { Injectable } from "@nestjs/common";
import { CiOperationalStatus } from "@shared/enums/domain.enums";
import { ErrorException } from "@shared/errors/error-exception";
import { AgreementRepository } from "../repositories/agreement.repository";
import { AgreementMapper } from "../mappers/agreement.mapper";
import { AgreementEntity } from "../../domain/entities/agreement.entity";
import { AgreementNotFoundError } from "../../contracting.errors";
import {
  type AgreementRecord,
  type ContractingReader,
  isCiAgreementCurrentlyValid,
  mapCiAgreementStatusToOperational,
} from "../../index-contracts";

/**
 * CONTRACTING_READER — the cross-context read surface for agreements.
 *
 * Depends on AgreementRepository ONLY. That is what keeps
 * ContractingReadModule a leaf, and it is why this could not simply be the old
 * ContractingReadFacade: that facade injected AgreementsService, which carries
 * eight dependencies including ReceivablesReadFacade behind a forwardRef. Nest
 * builds all of it regardless of which methods are called, so binding the facade
 * in a "leaf" would have reinstated the cycle behind a token.
 *
 * Every method here was previously a one-hop delegation to AgreementsService
 * that touched nothing but the repository, so the bodies move across unchanged.
 * Business rules stay where they belong: signing invariants on the aggregate,
 * status derivation in the two pure helpers on index-contracts.
 */
@Injectable()
export class ContractingReadAdapter implements ContractingReader {
  constructor(private readonly agreements: AgreementRepository) {}

  /** The stable flat wire shape (terms spread + derived signing facts). */
  private plain(props: Parameters<typeof AgreementEntity.reconstitute>[0]) {
// No cast: this is the anti-drift check. If the mapper output stops
    // satisfying AgreementRecord, the compiler fails here.
    const record: AgreementRecord = AgreementMapper.toPlain(
      AgreementEntity.reconstitute(props),
    );
    return record;
  }

  // ── current-agreement resolvers ─────────────────────────────────────────────

  async getLatestSignedForFranchiseProgram(
    franchiseId: string,
    programId: number,
  ) {
    const props = await this.agreements.findCurrentActiveForScope(
      franchiseId,
      programId,
    );
    return props ? this.plain(props) : null;
  }

  async getCurrentActiveAgreementForProgram(
    franchiseId: string,
    programId: number,
  ) {
    const props = await this.agreements.findCurrentActiveForScope(
      franchiseId,
      programId,
    );
    return props ? this.plain(props) : null;
  }

  async getMainAgreementForFranchise(franchiseId: string) {
    const props = await this.agreements.findMainAgreementForFranchise(
      franchiseId,
    );
    return props ? this.plain(props) : null;
  }

  async getAgreementRecordsByIds(agreementIds: number[]) {
    const rows = await this.agreements.findPropsByIds(agreementIds);
    return new Map(rows.map((p) => [p.id, this.plain(p)]));
  }

  async getAgreementStatusesByIds(agreementIds: number[]) {
    const rows = await this.agreements.findStatusesByIds(agreementIds);
    return new Map(rows.map((r) => [r.id, r.status]));
  }

  async hasActiveAgreementForProgram(franchiseId: string, programId: number) {
    const existing = await this.agreements.findOpenByFranchiseAndProgram(
      franchiseId,
      programId,
    );
    return !!existing;
  }

  // ── program-scope validation ────────────────────────────────────────────────

  async resolveProgramIdForFranchise(
    franchiseId: string,
    agreementId: number,
  ): Promise<number> {
    const entity = await this.agreements.findEntityById(agreementId);
    if (!entity) throw new AgreementNotFoundError();
    const props = entity.toProps();
    if (props.franchiseId !== franchiseId) {
      throw new ErrorException("FORBIDDEN");
    }
    if (props.programId == null) {
      throw new ErrorException(
        "INVALID_STATE",
        "Agreement is not bound to a program",
      );
    }
    return props.programId;
  }

  async assertProgramAccessForFranchise(
    franchiseId: string,
    programId: number,
  ): Promise<void> {
    const existing = await this.agreements.findOpenByFranchiseAndProgram(
      franchiseId,
      programId,
    );
    if (!existing) throw new ErrorException("FORBIDDEN");
  }

  async resolveProgramScopeForFranchise(
    franchiseId: string,
    input: { programId?: number | null; agreementId?: number | null },
  ): Promise<number | null> {
    if (input.programId != null && Number.isFinite(input.programId)) {
      await this.assertProgramAccessForFranchise(franchiseId, input.programId);
      return input.programId;
    }
    if (input.agreementId != null && Number.isFinite(input.agreementId)) {
      return this.resolveProgramIdForFranchise(franchiseId, input.agreementId);
    }
    return null;
  }

  // ── payment guards ──────────────────────────────────────────────────────────

  async getAgreementForPayment(agreementId: number, franchiseeId: number) {
    const entity = await this.agreements.findEntityByIdForFranchisee(
      agreementId,
      franchiseeId,
    );
    return entity ? this.plain(entity.toProps()) : null;
  }

  /**
   * One query, not two. The old facade fetched the record through
   * AgreementsService and then re-fetched the same row as an entity purely to
   * assert on it, with a non-null assertion papering over the second lookup.
   * The invariant itself is unchanged — it lives on the aggregate.
   */
  async requireSignedAgreementForPayment(
    agreementId: number,
    franchiseeId: number,
  ) {
    const entity = await this.agreements.findEntityByIdForFranchisee(
      agreementId,
      franchiseeId,
    );
    if (!entity) throw new ErrorException("NOT_FOUND", "Agreement not found");
    entity.assertSignedForPayment();
    return this.plain(entity.toProps());
  }

  async requireSignedAgreementForReceivableItemPayment(
    agreementId: number,
    franchiseeId: number,
  ) {
    const entity = await this.agreements.findEntityByIdForFranchisee(
      agreementId,
      franchiseeId,
    );
    if (!entity) throw new ErrorException("NOT_FOUND", "Agreement not found");
    entity.assertSignedForReceivableItemPayment();
    return this.plain(entity.toProps());
  }

  // ── system-internal + list reads ────────────────────────────────────────────

  async getAgreementById(agreementId: number) {
    const entity = await this.agreements.findEntityById(agreementId);
    if (!entity) throw new AgreementNotFoundError();
    return this.plain(entity.toProps());
  }

  async getSignedAgreementsDescForFranchise(franchiseId: string) {
    const rows = await this.agreements.findSignedAgreementsForFranchiseDesc(
      franchiseId,
    );
    return rows.map((p) => this.plain(p));
  }

  async listAgreementsByFranchiseIds(franchiseIds: string[]) {
    const rows = await this.agreements.findAllByFranchiseIdsForAdmin(
      franchiseIds,
    );
    return rows.map((p) => this.plain(p));
  }

  async findLatestDraftPropsForFranchise(franchiseId: string) {
    const props = await this.agreements.findLatestDraftForFranchise(franchiseId);
    return props ? this.plain(props) : null;
  }

  async findLatestDraftPropsForFranchiseProgram(
    franchiseId: string,
    programId: number,
  ) {
    const props = await this.agreements.findLatestDraftForFranchiseProgram(
      franchiseId,
      programId,
    );
    return props ? this.plain(props) : null;
  }

  countValidAgreementsForFranchise(franchiseId: string): Promise<number> {
    return this.agreements.countActiveForFranchise(franchiseId);
  }

  countOperationalFranchises(franchiseIds?: string[]): Promise<number> {
    return this.agreements.countDistinctFranchisesWithActiveAgreement(
      franchiseIds,
    );
  }

  listFranchiseIdsWithAgreements(filter: {
    programId?: number;
    activeOnly?: boolean;
  }): Promise<string[]> {
    return this.agreements.findDistinctFranchiseIdsWithAgreements(filter);
  }

  // ── course-instructor standing ──────────────────────────────────────────────

  /** HANDLER-scoped (the CI's agreement with their current handler franchise). */
  async isCourseInstructorCurrentlyValid(
    instructorId: number,
    asOf: Date = new Date(),
  ): Promise<boolean> {
    const latest = await this.agreements.findLatestByInstructor(instructorId);
    return isCiAgreementCurrentlyValid(latest as never, asOf);
  }

  /**
   * Per-franchise standing for multi-franchise CIs: the calling franchise's
   * OWN agreement with the CI is the gate (certificate eligibility etc.) —
   * an attached franchise whose agreement is unsigned/expired gets false even
   * while the handler's agreement is live.
   */
  async isCourseInstructorCurrentlyValidForFranchise(
    instructorId: number,
    franchiseId: string,
    asOf: Date = new Date(),
  ): Promise<boolean> {
    const latest = await this.agreements.findLatestByInstructorAndFranchise(
      instructorId,
      franchiseId,
    );
    return isCiAgreementCurrentlyValid(latest as never, asOf);
  }

  /** HANDLER-scoped (see isCourseInstructorCurrentlyValid). */
  async getCurrentCiAgreementForInstructor(instructorId: number) {
    // findLatestByInstructor (props), NOT findCurrentByInstructor (entity) —
    // matching the original delegation exactly. The two differ in what they
    // consider "current".
    const props = await this.agreements.findLatestByInstructor(instructorId);
    return props ? this.plain(props) : null;
  }

  async getCurrentCiAgreementForInstructorFranchise(
    instructorId: number,
    franchiseId: string,
  ) {
    const props = await this.agreements.findLatestByInstructorAndFranchise(
      instructorId,
      franchiseId,
    );
    return props ? this.plain(props) : null;
  }

  async getCiOperationalStatus(
    instructorId: number,
  ): Promise<CiOperationalStatus> {
    const latest = await this.agreements.findLatestByInstructor(instructorId);
    return mapCiAgreementStatusToOperational(latest?.status ?? null);
  }

  async getCiOperationalStatusMap(
    instructorIds: number[],
  ): Promise<Map<number, CiOperationalStatus>> {
    const latestById = await this.agreements.findLatestByInstructorIds(
      instructorIds,
    );
    const out = new Map<number, CiOperationalStatus>();
    for (const id of instructorIds) {
      out.set(
        id,
        mapCiAgreementStatusToOperational(latestById.get(id)?.status ?? null),
      );
    }
    return out;
  }

  getValidCourseInstructorIds(franchiseIds?: string[]): Promise<number[]> {
    return this.agreements.findInstructorIdsWithCurrentActive(franchiseIds);
  }

  async countOperationalCourseInstructors(
    franchiseIds?: string[],
  ): Promise<number> {
    return (
      await this.agreements.findInstructorIdsWithCurrentActive(franchiseIds)
    ).length;
  }
}
