import {
  AgreementKind,
  AgreementStatus,
  CiOperationalStatus,
} from "@shared/enums/domain.enums";

/**
 * The contracting context's cross-module READ contract.
 *
 * Import-free apart from shared-kernel, which the `index-contracts-is-leaf`
 * rule permits. That leaf property is the whole mechanism: it lets
 * ContractingReadModule declare `imports: []`, so the eleven consumers across
 * eight modules can read agreements without importing ContractingModule — which
 * is what put contracting inside several import cycles.
 *
 * The two pure helpers below live HERE rather than beside the facade on purpose.
 * They used to sit in contracting-read.facade.ts, and that file imports
 * AgreementsService; an adapter importing a helper from there would drag the
 * whole service graph back in and defeat the exercise.
 */

export const CONTRACTING_READER = Symbol("CONTRACTING_READER");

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
 * Is this the CI's currently-in-force agreement?
 *
 * Extracted so the rule exists once. Note it is deliberately NOT identical to
 * `AgreementRepository.findInstructorIdsWithCurrentActive`, which applies the
 * same test in SQL with `expiresAt > now` where this uses `asOf <= expiresAt` —
 * an inclusive-vs-exclusive boundary difference that predates this extraction.
 * Kept as-is so behaviour does not change; worth reconciling separately.
 */
export function isCiAgreementCurrentlyValid(
  latest: { status: AgreementStatus; expiresAt?: Date | null } | null,
  asOf: Date = new Date(),
): boolean {
  if (!latest) return false;
  if (latest.status !== AgreementStatus.Active) return false;
  if (!latest.expiresAt) return false;
  return asOf <= latest.expiresAt;
}

/**
 * The flat agreement wire shape other contexts consume.
 *
 * Declared explicitly rather than inferred from AgreementMapper, because this
 * file must not import contracting internals. The adapter returns the mapper's
 * output WITHOUT a cast, so if the two ever diverge the compiler says so —
 * that is the anti-drift check.
 */
export interface AgreementRecord {
  id: number;
  kind: AgreementKind;
  origin: string;
  status: AgreementStatus;
  franchiseId: string;
  franchiseeId: number;
  programId: number | null;
  courseInstructorId: number | null;
  supersedesId: number | null;
  title: string | null;
  notes: string | null;
  metadata: unknown;
  contentTemplateId: number | null;
  terms: unknown;
  tenure: number | null;
  activatedAt: Date | null;
  expiresAt: Date | null;
  // legacy flat term fields (FE + cross-context prop reads)
  franchiseFee: number | null;
  monthlyFee: number | null;
  materialCost: number | null;
  kitCost: number | null;
  royalty: number | null;
  ciShare: number | null;
  franchiseShare: number | null;
  gstFranchiseFee: boolean | null;
  gstRoyalty: boolean | null;
  gstMaterialCost: boolean | null;
  installment: boolean | null;
  installmentMonths: number | null;
  downPayment: number | null;
  trainingPlan: unknown;
  // derived signing facts
  signed: boolean;
  fullySigned: boolean;
  franchiseeSignedAt: Date | null;
  dateOfSigning: Date | null;
  signatories: unknown[];
}

export interface ContractingReader {
  // ── current-agreement resolvers ───────────────────────────────────────────
  getLatestSignedForFranchiseProgram(
    franchiseId: string,
    programId: number,
  ): Promise<AgreementRecord | null>;
  getCurrentActiveAgreementForProgram(
    franchiseId: string,
    programId: number,
  ): Promise<AgreementRecord | null>;
  getMainAgreementForFranchise(
    franchiseId: string,
  ): Promise<AgreementRecord | null>;
  /** Keyed by agreement id — parties resolve through this. */
  getAgreementRecordsByIds(
    ids: number[],
  ): Promise<Map<number, AgreementRecord>>;
  getAgreementStatusesByIds(ids: number[]): Promise<Map<number, string>>;
  hasActiveAgreementForProgram(
    franchiseId: string,
    programId: number,
  ): Promise<boolean>;
  /** Validate-or-resolve for list endpoints during the agreementId→programId migration. */
  resolveProgramScopeForFranchise(
    franchiseId: string,
    input: { programId?: number | null; agreementId?: number | null },
  ): Promise<number | null>;
  resolveProgramIdForFranchise(
    franchiseId: string,
    agreementId: number,
  ): Promise<number>;
  assertProgramAccessForFranchise(
    franchiseId: string,
    programId: number,
  ): Promise<void>;

  // ── payment guards (invariant lives on the aggregate) ─────────────────────
  getAgreementForPayment(
    agreementId: number,
    franchiseeId: number,
  ): Promise<AgreementRecord | null>;
  requireSignedAgreementForPayment(
    agreementId: number,
    franchiseeId: number,
  ): Promise<AgreementRecord>;
  requireSignedAgreementForReceivableItemPayment(
    agreementId: number,
    franchiseeId: number,
  ): Promise<AgreementRecord>;

  // ── system-internal + list reads ──────────────────────────────────────────
  getAgreementById(agreementId: number): Promise<AgreementRecord>;
  getSignedAgreementsDescForFranchise(
    franchiseId: string,
  ): Promise<AgreementRecord[]>;
  listAgreementsByFranchiseIds(
    franchiseIds: string[],
  ): Promise<AgreementRecord[]>;
  findLatestDraftPropsForFranchise(
    franchiseId: string,
  ): Promise<AgreementRecord | null>;
  findLatestDraftPropsForFranchiseProgram(
    franchiseId: string,
    programId: number,
  ): Promise<AgreementRecord | null>;
  countValidAgreementsForFranchise(franchiseId: string): Promise<number>;
  countOperationalFranchises(franchiseIds?: string[]): Promise<number>;
  /**
   * Distinct franchise ids having ≥1 non-CI agreement matching the filter.
   * Both conditions apply to the SAME agreement row, so
   * `{programId, activeOnly: true}` means "ACTIVE agreement FOR that program".
   */
  listFranchiseIdsWithAgreements(filter: {
    programId?: number;
    activeOnly?: boolean;
  }): Promise<string[]>;

  // ── course-instructor standing ────────────────────────────────────────────
  // The instructor-only variants are HANDLER-scoped: they read the CI's
  // agreement with their current handler franchise. Use the *ForFranchise
  // variants wherever a specific (possibly non-handler) franchise is acting.
  isCourseInstructorCurrentlyValid(
    instructorId: number,
    asOf?: Date,
  ): Promise<boolean>;
  isCourseInstructorCurrentlyValidForFranchise(
    instructorId: number,
    franchiseId: string,
    asOf?: Date,
  ): Promise<boolean>;
  getCurrentCiAgreementForInstructor(
    instructorId: number,
  ): Promise<AgreementRecord | null>;
  getCurrentCiAgreementForInstructorFranchise(
    instructorId: number,
    franchiseId: string,
  ): Promise<AgreementRecord | null>;
  getCiOperationalStatus(instructorId: number): Promise<CiOperationalStatus>;
  getCiOperationalStatusMap(
    instructorIds: number[],
  ): Promise<Map<number, CiOperationalStatus>>;
  getValidCourseInstructorIds(franchiseIds?: string[]): Promise<number[]>;
  countOperationalCourseInstructors(franchiseIds?: string[]): Promise<number>;
}
