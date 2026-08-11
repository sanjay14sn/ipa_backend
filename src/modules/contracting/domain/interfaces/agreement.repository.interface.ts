import type { Transaction } from "@sequelize/core";
import { AgreementKind } from "@shared/enums/domain.enums";
import { AgreementEntity, AgreementProps } from "../entities/agreement.entity";

export interface TxOptions {
  transaction?: Transaction;
}

/**
 * Aggregate-oriented repository contract for the unified Agreement root
 * (signatories always load/persist with the root). Only what flows need;
 * list/read-model queries live on the concrete repository.
 */
export interface IAgreementRepository {
  findEntityById(id: number, opts?: TxOptions): Promise<AgreementEntity | null>;
  /** Row-locks the root (FOR UPDATE) for lifecycle commands. */
  findByIdForUpdate(
    id: number,
    opts: { transaction: Transaction },
  ): Promise<AgreementEntity | null>;
  findEntityByIdForFranchisee(
    id: number,
    franchiseeId: number,
  ): Promise<AgreementEntity | null>;
  findEntityByIdForInstructor(
    id: number,
    instructorId: number,
  ): Promise<AgreementEntity | null>;

  /** Inserts root + signatory rows; translates 23505 -> AgreementScopeConflictError. */
  createAgreement(
    entity: AgreementEntity,
    opts?: TxOptions,
  ): Promise<AgreementEntity>;
  /** Updates root + upserts signatories by (agreementId, role); 23505 translated. */
  save(entity: AgreementEntity, opts?: TxOptions): Promise<AgreementEntity>;

  /** Live (APPROVED/ACTIVE/SUSPENDED) row for a franchise/program scope. */
  findCurrentForScope(
    franchiseId: string,
    programId: number | null,
    kinds: AgreementKind[],
    opts?: TxOptions & { forUpdate?: boolean },
  ): Promise<AgreementEntity | null>;
  /** The deterministic current-ACTIVE resolver (students / order pricing). */
  findCurrentActiveForScope(
    franchiseId: string,
    programId: number,
  ): Promise<AgreementProps | null>;
  /** Live CI agreement for one (instructor, franchise) pair. */
  findCurrentByInstructorAndFranchise(
    instructorId: number,
    franchiseId: string,
    opts?: TxOptions & { forUpdate?: boolean },
  ): Promise<AgreementEntity | null>;
  /**
   * Latest CI agreement regardless of status, HANDLER-pinned (rows whose
   * franchise is the CI's current handler) — operational-status reads.
   */
  findLatestByInstructor(instructorId: number): Promise<AgreementProps | null>;
  /** Latest CI agreement for one (instructor, franchise) pair, any status. */
  findLatestByInstructorAndFranchise(
    instructorId: number,
    franchiseId: string,
  ): Promise<AgreementProps | null>;
  /** All CI agreements across every franchise, newest first (multi-franchise panel). */
  findAllByInstructorAnyFranchise(
    instructorId: number,
  ): Promise<AgreementProps[]>;
  /** Handler-chain CI agreements, oldest first (renewal history). */
  findAllByInstructor(instructorId: number): Promise<AgreementProps[]>;
  findLatestByInstructorIds(
    instructorIds: number[],
  ): Promise<Map<number, AgreementProps>>;
  /** Latest FRANCHISE-kind agreement for the franchise, any status. */
  findMainAgreementForFranchise(
    franchiseId: string,
  ): Promise<AgreementProps | null>;

  /** Expiry sweep: ids of live rows whose window lapsed, keyset-paginated. */
  findExpiryCandidateIds(
    asOf: Date,
    limit: number,
    afterId?: number,
  ): Promise<number[]>;

  /** Conditional one-time kit-dispatch claim (atomic UPDATE). */
  claimFranchiseKitDispatch(
    agreementId: number,
    orderId: number,
    transaction?: Transaction,
  ): Promise<boolean>;
  /** Async signed-PDF artifact write (AGREEMENT_SIGNED listener only). */
  updateSignedPdfPath(id: number, path: string): Promise<void>;
}
