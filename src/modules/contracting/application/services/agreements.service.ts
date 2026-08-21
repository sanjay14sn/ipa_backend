import { Inject, Injectable } from "@nestjs/common";
import { Transaction } from "@sequelize/core";
import { AgreementRepository } from "../../infrastructure/repositories/agreement.repository";
import {
  AgreementEntity,
  AgreementProps,
} from "../../domain/entities/agreement.entity";
import {
  AgreementKind,
  AgreementOrigin,
  AgreementSignatoryRole,
  AgreementStatus,
  UnpaidItemsPolicy,
} from "@shared/enums/domain.enums";
import {
  FRANCHISE_READER,
  type FranchiseReader,
} from "@franchise-network/index-contracts";
import { TransactionService } from "@infra/database/transaction.service";
import { ErrorException } from "@shared/errors/error-exception";
import type { AdminJwtPayload } from "@infra/auth/auth.types";
import {
  AgreementNotFoundError,
  AgreementNotRenewableError,
  AgreementNotZeroFeeError,
} from "../../contracting.errors";
import { AgreementLifecycleEvent } from "@shared/events/domain-events.classes";
import { AgreementsEventEmitter } from "../../events/agreements.emitter";
import { ListQueryDto } from "@shared/pagination/pagination.dto";
import {
  CreateDraftAgreementApplicationInput,
  CreateOrUpdateDraftWithTermsInput,
} from "../dto/agreements-service.inputs";
import { RenewAgreementDto } from "../dto/renew-agreement.dto";
import { RenewCiAgreementDto } from "../dto/renew-ci-agreement.dto";
import { UpdateAgreementDetailsDto } from "../dto/update-agreement-details.dto";
import { ReceivablesReadFacade } from "../../../receivables/application/services/receivables-read.facade";
import { ProgramAgreementTemplateReadFacade } from "@academic-catalog/application/services/program-agreement-template-read.facade";
import { AcademicCatalogReadFacade } from "@academic-catalog/application/services/academic-catalog-read.facade";
import { AgreementContentResolverService } from "./agreement-content-resolver.service";
import { AgreementScopeNamesService } from "./agreement-scope-names.service";
import type {
  AgreementContent,
  AgreementTemplateKind,
} from "@shared/types/agreement-content";
import { AgreementMapper } from "../../infrastructure/mappers/agreement.mapper";
import {
  CiTerms,
  FranchiseTerms,
  isFranchiseTerms,
} from "../../domain/value-objects/agreement-terms";
import {
  CiTrainingPlanInput,
  validateCiTrainingPlan,
} from "../../domain/validators/ci-training-plan.validator";

/**
 * Application service for the unified Agreement aggregate (FRANCHISE, PROGRAM
 * and CI kinds — one table, one state machine). Signing lives in
 * AgreementSigningService; activation-on-payment in AgreementPaymentListener.
 */
@Injectable()
export class AgreementsService {
  constructor(
    private readonly agreementRepo: AgreementRepository,
    @Inject(FRANCHISE_READER)
    private readonly franchiseRepo: FranchiseReader,
    private readonly agreementsEmitter: AgreementsEventEmitter,
    private readonly transactions: TransactionService,
    private readonly agreementTemplates: ProgramAgreementTemplateReadFacade,
    private readonly catalog: AcademicCatalogReadFacade,
    private readonly contentResolver: AgreementContentResolverService,
    private readonly receivables: ReceivablesReadFacade,
    private readonly scopeNames: AgreementScopeNamesService,
  ) {}

  // ── helpers ────────────────────────────────────────────────────────────────

  private agreementTemplateKind(origin: AgreementOrigin): AgreementTemplateKind {
    return origin === AgreementOrigin.RENEWAL ? "RENEWAL" : "INITIAL";
  }

  /** Current template VERSION (program-specific or global default) to LOCK onto a new agreement at creation. */
  private async lockedTemplateIdFor(
    programId: number | null,
    origin: AgreementOrigin,
  ): Promise<number | null> {
    const tpl = await this.agreementTemplates.getCurrentOrDefault(
      programId,
      this.agreementTemplateKind(origin),
    );
    return tpl ? tpl.id : null;
  }

  /**
   * Resolve an agreement's legal document ON DEMAND from its locked template
   * version (falling back to the program's current/default template).
   */
  private async resolveAgreementContent(
    record: ReturnType<typeof AgreementMapper.toPlain>,
  ): Promise<AgreementContent | null> {
    const kind = this.agreementTemplateKind(record.origin);
    const template =
      (record.contentTemplateId != null
        ? await this.agreementTemplates.getVersion(record.contentTemplateId)
        : null) ??
      (await this.agreementTemplates.getCurrentOrDefault(
        record.programId,
        kind,
      ));
    if (!template) return null;
    return this.contentResolver.resolve(template.content, record);
  }

  /** The stable flat wire shape (terms spread + derived signing facts). */
  private plainFromProps(props: AgreementProps) {
    return AgreementMapper.toPlain(AgreementEntity.reconstitute(props));
  }

  private lifecycleEvent(
    props: AgreementProps,
    extras: Partial<{
      supersedesId: number | null;
      successorAgreementId: number | null;
      unpaidItemsPolicy: UnpaidItemsPolicy | null;
      cancelReason: string | null;
      reason: string | null;
      backfill: boolean;
      franchiseName: string | null;
      programName: string | null;
      instructorName: string | null;
    }> = {},
  ): AgreementLifecycleEvent {
    return new AgreementLifecycleEvent(
      props.id,
      props.kind,
      props.origin,
      props.franchiseId,
      props.franchiseeId,
      props.programId,
      props.courseInstructorId,
      extras.supersedesId ?? props.supersedesId ?? null,
      extras.successorAgreementId ?? null,
      extras.unpaidItemsPolicy ?? null,
      extras.cancelReason ?? null,
      extras.reason ?? null,
      extras.backfill,
      extras.franchiseName ?? null,
      extras.programName ?? null,
      extras.instructorName ?? null,
    );
  }

  private isSuperAdmin(admin?: AdminJwtPayload): boolean {
    return admin?.adminRole === "super";
  }

  async getVisibleFranchiseIdsForAdmin(
    admin?: AdminJwtPayload,
  ): Promise<string[] | null> {
    // Delegated: the port already owns this scoping rule, and having it in two
    // places is how the two would drift.
    return this.franchiseRepo.listVisibleFranchiseIdsForAdmin(admin);
  }

  private async assertAdminCanAccessFranchise(
    franchiseId: string,
    admin?: AdminJwtPayload,
  ): Promise<void> {
    if (!admin || this.isSuperAdmin(admin)) return;
    const franchise = await this.franchiseRepo.findById(franchiseId);
    if (!franchise || franchise.assignedAdminId !== admin.sub) {
      throw new ErrorException("FORBIDDEN");
    }
  }

  private franchiseTermsFromInput(input: {
    franchiseFee: number;
    monthlyFee: number;
    materialCost: number;
    kitCost: number;
    royalty: number;
    ciShare: number;
    franchiseShare: number;
    gstFranchiseFee: boolean;
    gstRoyalty: boolean;
    gstMaterialCost: boolean;
    installment: boolean;
    installmentMonths?: number | null;
    downPayment?: number | null;
  }): FranchiseTerms {
    return {
      version: 1,
      franchiseFee: input.franchiseFee,
      monthlyFee: input.monthlyFee,
      materialCost: input.materialCost,
      kitCost: input.kitCost,
      royalty: input.royalty,
      ciShare: input.ciShare,
      franchiseShare: input.franchiseShare,
      installment: input.installment,
      installmentMonths: input.installmentMonths ?? null,
      downPayment: input.downPayment ?? null,
      gst: {
        franchiseFee: input.gstFranchiseFee,
        royalty: input.gstRoyalty,
        materialCost: input.gstMaterialCost,
      },
    };
  }

  // ── cross-context reads (now served by ContractingReadAdapter) ────────────

  /** True when an open (live or draft) FRANCHISE/PROGRAM agreement covers the pair. */
  async hasActiveAgreementForProgram(
    franchiseId: string,
    programId: number,
  ): Promise<boolean> {
    const existing = await this.agreementRepo.findOpenByFranchiseAndProgram(
      franchiseId,
      programId,
    );
    return existing !== null;
  }

  /** The deterministic current-ACTIVE resolver (students / order pricing). */
  async getCurrentActiveAgreementForProgram(
    franchiseId: string,
    programId: number,
  ) {
    const props = await this.agreementRepo.findCurrentActiveForScope(
      franchiseId,
      programId,
    );
    return props ? this.plainFromProps(props) : null;
  }

  async getAgreementStatusesByIds(
    agreementIds: number[],
  ): Promise<Map<number, string>> {
    const rows = await this.agreementRepo.findStatusesByIds(agreementIds);
    return new Map(rows.map((r) => [r.id, r.status]));
  }

  /** Bulk full-record lookup (receivables summaries/events resolve parties through it). */
  async getAgreementRecordsByIds(agreementIds: number[]) {
    const rows = await this.agreementRepo.findPropsByIds(agreementIds);
    return new Map(rows.map((p) => [p.id, this.plainFromProps(p)]));
  }

  async resolveProgramIdForFranchise(
    franchiseId: string,
    agreementId: number,
  ): Promise<number> {
    const entity = await this.agreementRepo.findEntityById(agreementId);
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
    const existing = await this.agreementRepo.findOpenByFranchiseAndProgram(
      franchiseId,
      programId,
    );
    if (!existing) {
      throw new ErrorException("FORBIDDEN");
    }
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

  // ── draft & terms ──────────────────────────────────────────────────────────

  /** Admin sets terms: create or update the Draft FRANCHISE agreement. */
  async createOrUpdateDraftWithTerms(input: CreateOrUpdateDraftWithTermsInput) {
    const tenure = input.tenure > 0 ? input.tenure : 12;
    const terms = this.franchiseTermsFromInput(input);
    const existing = await this.agreementRepo.findLatestDraftEntityForFranchise(
      input.franchiseId,
      input.programId,
    );
    if (existing) {
      const merged = existing.updateTerms(
        { terms, tenure, programId: input.programId },
        input.adminId,
      );
      const saved = await this.agreementRepo.save(merged);
      return this.plainFromProps(saved.toProps());
    }

    const contentTemplateId = await this.lockedTemplateIdFor(
      input.programId,
      AgreementOrigin.NEW,
    );
    const draft = AgreementEntity.createDraft({
      franchiseId: input.franchiseId,
      franchiseeId: input.franchiseeId,
      programId: input.programId,
      title: `Franchise agreement ${input.franchiseId}`,
      contentTemplateId,
      createdBy: input.adminId,
    }).updateTerms({ terms, tenure, programId: input.programId }, input.adminId);
    const saved = await this.agreementRepo.createAgreement(draft);
    return this.plainFromProps(saved.toProps());
  }

  async getExistingDraftForApprovedFranchise(
    franchiseId: string,
    programId: number,
  ) {
    const draft = await this.agreementRepo.findLatestDraftEntityForFranchise(
      franchiseId,
      programId,
    );
    if (!draft) return null;
    const terms = draft.toProps().terms;
    if (
      !isFranchiseTerms(draft.kind, terms) ||
      !terms.franchiseFee ||
      terms.franchiseFee <= 0
    ) {
      return null;
    }
    return this.plainFromProps(draft.toProps());
  }

  /** Admin manual draft (FRANCHISE kind only; terms filled via set-terms flow). */
  async createDraft(
    input: {
      franchiseId: string;
      franchiseeId: number;
      programId: number;
      title: string;
      notes?: string | null;
      createdBy: number;
    },
    adminScope?: AdminJwtPayload,
  ) {
    await this.assertAdminCanAccessFranchise(input.franchiseId, adminScope);
    const contentTemplateId = await this.lockedTemplateIdFor(
      input.programId,
      AgreementOrigin.NEW,
    );
    const entity = AgreementEntity.createDraft({
      franchiseId: input.franchiseId,
      franchiseeId: input.franchiseeId,
      programId: input.programId,
      title: input.title,
      notes: input.notes ?? null,
      contentTemplateId,
      createdBy: input.createdBy,
    });
    const saved = await this.agreementRepo.createAgreement(entity);
    return this.plainFromProps(saved.toProps());
  }

  /** Application flow: Draft FRANCHISE agreement inside the public-apply transaction. */
  async createDraftAgreementApplication(
    input: CreateDraftAgreementApplicationInput,
    t: Transaction,
  ): Promise<AgreementProps> {
    return this.agreementRepo.createDraftNewFranchiseApplication(input, t);
  }

  /**
   * DRAFT -> APPROVED (issue for signature). Kept name for the
   * franchise-approved listener + legacy admin route.
   */
  async sendForSignature(
    agreementId: number,
    adminId: number,
    adminScope?: AdminJwtPayload,
  ) {
    const entity = await this.agreementRepo.findEntityById(agreementId);
    if (!entity) throw new AgreementNotFoundError();
    const props = entity.toProps();
    await this.assertAdminCanAccessFranchise(props.franchiseId, adminScope);
    if (props.status !== AgreementStatus.Draft) {
      return this.plainFromProps(props); // already issued — no-op
    }
    const approved = entity.approve(adminId);
    const savedProps = await this.transactions.run(async (t) => {
      const saved = await this.agreementRepo.save(approved, { transaction: t });
      const sp = saved.toProps();
      await this.agreementsEmitter.emitAgreementIssued(
        this.lifecycleEvent(sp),
        t,
      );
      return sp;
    });
    return this.plainFromProps(savedProps);
  }

  /**
   * Program-request approval: agreement born APPROVED with full terms, in the
   * caller's transaction (request link + agreement create commit atomically).
   */
  async createApprovedForProgramRequest(
    input: {
      franchiseId: string;
      franchiseeId: number;
      programId: number;
      title: string;
      tenure: number;
      franchiseFee: number;
      monthlyFee: number;
      materialCost: number;
      kitCost: number;
      royalty: number;
      ciShare: number;
      franchiseShare: number;
      gstFranchiseFee: boolean;
      gstRoyalty: boolean;
      gstMaterialCost: boolean;
      installment: boolean;
      installmentMonths?: number | null;
      downPayment?: number | null;
      createdBy: number;
    },
    t?: Transaction,
  ): Promise<AgreementProps> {
    const tenure = input.tenure > 0 ? input.tenure : 12;
    const contentTemplateId = await this.lockedTemplateIdFor(
      input.programId,
      AgreementOrigin.NEW,
    );
    const entity = AgreementEntity.createApproved({
      kind: AgreementKind.PROGRAM,
      contentTemplateId,
      franchiseId: input.franchiseId,
      franchiseeId: input.franchiseeId,
      programId: input.programId,
      title: input.title,
      terms: this.franchiseTermsFromInput(input),
      tenure,
      createdBy: input.createdBy,
    });
    const saved = await this.agreementRepo.createAgreement(entity, {
      transaction: t,
    });
    const props = saved.toProps();
    await this.agreementsEmitter.emitAgreementIssued(
      this.lifecycleEvent(props),
      t,
    );
    return props;
  }

  // ── CI issuance ────────────────────────────────────────────────────────────

  /**
   * COURSE_INSTRUCTOR_APPROVED -> kind=CI agreement born APPROVED. Idempotent
   * (an existing live CI agreement short-circuits). ciShare is copied from the
   * franchise's current ACTIVE agreement for the program; the training-fee
   * plan (single-call approval) is validated against the program's training
   * levels and snapshotted into terms.
   */
  async issueCiAgreement(input: {
    instructorId: number;
    instructorCode: string;
    franchiseId: string;
    franchiseeId: number;
    programId: number;
    tenure: number;
    trainingPlan?: CiTrainingPlanInput[] | null;
    title?: string;
  }) {
    // Per-(CI, franchise): a CI may hold one live agreement with EACH attached
    // franchise, so idempotency is scoped to the pair, not the instructor.
    const existing = await this.agreementRepo.findCurrentByInstructorAndFranchise(
      input.instructorId,
      input.franchiseId,
    );
    if (existing) return this.plainFromProps(existing.toProps());

    const franchiseAgreement =
      await this.agreementRepo.findCurrentActiveForScope(
        input.franchiseId,
        input.programId,
      );
    const franchiseTerms =
      franchiseAgreement &&
      isFranchiseTerms(franchiseAgreement.kind, franchiseAgreement.terms)
        ? (franchiseAgreement.terms as FranchiseTerms)
        : null;

    let trainingPlan: CiTerms["trainingPlan"];
    if (input.trainingPlan && input.trainingPlan.length) {
      const programLevels = await this.catalog.findTrainingLevelsByProgram(
        input.programId,
      );
      trainingPlan = validateCiTrainingPlan(
        input.trainingPlan,
        programLevels as {
          id: number;
          name: string;
          code: string;
          displayOrder: number;
        }[],
      );
    }

    const terms: CiTerms = {
      version: 1,
      ciShare: franchiseTerms?.ciShare ?? null,
      ...(trainingPlan ? { trainingPlan } : {}),
    };

    const entity = AgreementEntity.createApproved({
      kind: AgreementKind.CI,
      franchiseId: input.franchiseId,
      franchiseeId: input.franchiseeId,
      programId: input.programId,
      courseInstructorId: input.instructorId,
      title:
        input.title ?? `Course Instructor Agreement ${input.instructorCode}`,
      terms,
      tenure: input.tenure,
    });

    const savedProps = await this.transactions.run(async (t) => {
      const saved = await this.agreementRepo.createAgreement(entity, {
        transaction: t,
      });
      const sp = saved.toProps();
      await this.agreementsEmitter.emitAgreementIssued(
        this.lifecycleEvent(sp, { instructorName: input.instructorCode }),
        t,
      );
      return sp;
    });
    return this.plainFromProps(savedProps);
  }

  // ── lists & reads ──────────────────────────────────────────────────────────

  async listForFranchisee(franchiseeId: number, query: ListQueryDto = {}) {
    const franchiseId = query.franchiseId;
    const page = await this.agreementRepo.findPaginatedForFranchisee(
      franchiseeId,
      query,
      franchiseId != null && franchiseId !== "" ? franchiseId : undefined,
    );
    return {
      rows: page.rows.map((p) => ({
        ...this.plainFromProps(p),
        franchise: p.franchise,
        franchisee: p.franchisee,
      })),
      total: page.total,
      page: page.page,
      limit: page.limit,
    };
  }

  async listForAdmin(query: ListQueryDto = {}, admin?: AdminJwtPayload) {
    const visibleFranchiseIds = await this.getVisibleFranchiseIdsForAdmin(admin);
    const page = await this.agreementRepo.findPaginatedForAdmin(
      query,
      visibleFranchiseIds ?? undefined,
    );
    return {
      rows: page.rows.map((p) => ({
        ...this.plainFromProps(p),
        franchise: p.franchise,
        franchisee: p.franchisee,
      })),
      total: page.total,
      page: page.page,
      limit: page.limit,
    };
  }

  async getAgreementForAdmin(agreementId: number, admin?: AdminJwtPayload) {
    const entity = await this.agreementRepo.findEntityById(agreementId);
    if (!entity) throw new AgreementNotFoundError();
    await this.assertAdminCanAccessFranchise(entity.toProps().franchiseId, admin);
    return this.plainFromProps(entity.toProps());
  }

  async getAgreementForFranchisee(agreementId: number, franchiseeId: number) {
    const entity = await this.agreementRepo.findEntityByIdForFranchisee(
      agreementId,
      franchiseeId,
    );
    if (!entity) throw new AgreementNotFoundError();
    return this.plainFromProps(entity.toProps());
  }

  async getAgreementById(agreementId: number) {
    const entity = await this.agreementRepo.findEntityById(agreementId);
    if (!entity) throw new AgreementNotFoundError();
    return this.plainFromProps(entity.toProps());
  }

  /** Billing: load agreement for payment initiation (franchisee-scoped). */
  async getAgreementForPayment(agreementId: number, franchiseeId: number) {
    const entity = await this.agreementRepo.findEntityByIdForFranchisee(
      agreementId,
      franchiseeId,
    );
    return entity ? this.plainFromProps(entity.toProps()) : null;
  }

  async getSignedAgreementsDescForFranchise(franchiseId: string) {
    const rows =
      await this.agreementRepo.findSignedAgreementsForFranchiseDesc(franchiseId);
    return rows.map((p) => this.plainFromProps(p));
  }

  async getMainAgreementForFranchise(franchiseId: string) {
    const props =
      await this.agreementRepo.findMainAgreementForFranchise(franchiseId);
    return props ? this.plainFromProps(props) : null;
  }

  async countValidAgreementsForFranchise(franchiseId: string): Promise<number> {
    return this.agreementRepo.countActiveForFranchise(franchiseId);
  }

  /**
   * Every agreement row naming the instructor, any kind/status — the CI
   * hard-delete guard (mirrors the ON DELETE RESTRICT FK).
   */
  async countAgreementsTouchingInstructor(
    instructorId: number,
  ): Promise<number> {
    return this.agreementRepo.countByInstructor(instructorId);
  }

  /**
   * Every issued (non-Draft) agreement row for the franchise, CI kind
   * included — the franchise hard-delete guard.
   */
  async countNonDraftAgreementsForFranchise(
    franchiseId: string,
  ): Promise<number> {
    return this.agreementRepo.countNonDraftForFranchise(franchiseId);
  }

  /**
   * Franchise hard delete only: Draft rows are unsigned terms with no
   * receivables or signatures, so they go with their franchise.
   */
  async deleteDraftAgreementsForFranchise(
    franchiseId: string,
    transaction?: Transaction,
  ): Promise<number> {
    return this.agreementRepo.deleteDraftsForFranchise(franchiseId, transaction);
  }

  async countOperationalFranchises(franchiseIds?: string[]): Promise<number> {
    return this.agreementRepo.countDistinctFranchisesWithActiveAgreement(
      franchiseIds,
    );
  }

  async getLatestSignedForFranchiseProgram(
    franchiseId: string,
    programId: number,
  ) {
    const props = await this.agreementRepo.findCurrentActiveForScope(
      franchiseId,
      programId,
    );
    return props ? this.plainFromProps(props) : null;
  }

  async listAgreementsByFranchiseIds(franchiseIds: string[]) {
    const rows =
      await this.agreementRepo.findAllByFranchiseIdsForAdmin(franchiseIds);
    return rows.map((p) => this.plainFromProps(p));
  }

  async findLatestDraftPropsForFranchise(franchiseId: string) {
    const props =
      await this.agreementRepo.findLatestDraftForFranchise(franchiseId);
    return props ? this.plainFromProps(props) : null;
  }

  async findLatestDraftPropsForFranchiseProgram(
    franchiseId: string,
    programId: number,
  ) {
    const props = await this.agreementRepo.findLatestDraftForFranchiseProgram(
      franchiseId,
      programId,
    );
    return props ? this.plainFromProps(props) : null;
  }

  /** Entity load for the franchise-kit dispatch guard. */
  async getAgreementEntityById(
    agreementId: number,
  ): Promise<AgreementEntity | null> {
    return this.agreementRepo.findEntityById(agreementId);
  }

  async claimFranchiseKitDispatch(
    agreementId: number,
    orderId: number,
  ): Promise<boolean> {
    return this.agreementRepo.claimFranchiseKitDispatch(agreementId, orderId);
  }

  // ── CI standing reads ──────────────────────────────────────────────────────

  async getCurrentCiAgreementForInstructor(instructorId: number) {
    const props = await this.agreementRepo.findLatestByInstructor(instructorId);
    return props ? this.plainFromProps(props) : null;
  }

  /**
   * LIVE (APPROVED/ACTIVE/SUSPENDED) CI agreement for one (instructor,
   * franchise) pair — the attach/transfer orchestration's existence check.
   */
  async getCurrentLiveCiAgreementForInstructorFranchise(
    instructorId: number,
    franchiseId: string,
  ) {
    const entity = await this.agreementRepo.findCurrentByInstructorAndFranchise(
      instructorId,
      franchiseId,
    );
    return entity ? this.plainFromProps(entity.toProps()) : null;
  }

  /**
   * Attach-time back-fill: the CI already worked at this franchise before
   * being recorded, so the per-franchise agreement is signed by both parties
   * at `signedAt` (real entity transitions, like setupExistingCI) and
   * promoted to ACTIVE immediately — no portal round-trip. Expiry derives
   * from signedAt + tenure, so a long-past start date can produce an
   * already-lapsed agreement (the daily sweep expires it) — intended.
   * Same per-(CI, franchise) idempotency as issueCiAgreement; no
   * trainingPlan (that stays on the handler agreement).
   */
  async issueBackSignedCiAgreement(input: {
    instructorId: number;
    instructorCode: string;
    franchiseId: string;
    franchiseeId: number;
    programId: number;
    tenure: number;
    signedAt: Date;
    createdBy?: number | null;
    title?: string;
  }) {
    const existing = await this.agreementRepo.findCurrentByInstructorAndFranchise(
      input.instructorId,
      input.franchiseId,
    );
    if (existing) return this.plainFromProps(existing.toProps());

    const franchiseAgreement =
      await this.agreementRepo.findCurrentActiveForScope(
        input.franchiseId,
        input.programId,
      );
    const franchiseTerms =
      franchiseAgreement &&
      isFranchiseTerms(franchiseAgreement.kind, franchiseAgreement.terms)
        ? (franchiseAgreement.terms as FranchiseTerms)
        : null;
    const terms: CiTerms = {
      version: 1,
      ciShare: franchiseTerms?.ciShare ?? null,
    };

    const savedProps = await this.transactions.run(async (t) => {
      const created = await this.createBackSignedAgreement(
        {
          kind: AgreementKind.CI,
          franchiseId: input.franchiseId,
          franchiseeId: input.franchiseeId,
          programId: input.programId,
          courseInstructorId: input.instructorId,
          title:
            input.title ??
            `Course Instructor Agreement ${input.instructorCode}`,
          terms,
          tenure: input.tenure,
          signedAt: input.signedAt,
          createdBy: input.createdBy ?? null,
        },
        t,
      );
      return this.activateBackfilled(created.id, t, input.signedAt);
    });
    return this.plainFromProps(savedProps);
  }

  async isCourseInstructorCurrentlyValid(
    instructorId: number,
    asOf: Date = new Date(),
  ): Promise<boolean> {
    const latest = await this.agreementRepo.findLatestByInstructor(instructorId);
    if (!latest) return false;
    if (latest.status !== AgreementStatus.Active) return false;
    if (!latest.expiresAt) return false;
    return asOf <= latest.expiresAt;
  }

  // ── activation (invoked by AgreementPaymentListener) ───────────────────────

  /**
   * Lump-sum fee payment captured -> APPROVED+signed agreement activates.
   * Idempotent no-op on mismatch or already-ACTIVE.
   */
  async activateOnFeePayment(input: {
    agreementId: number;
    franchiseId?: string | null;
    franchiseeId?: number | null;
  }): Promise<void> {
    await this.transactions.run(async (t) => {
      const entity = await this.agreementRepo.findByIdForUpdate(
        input.agreementId,
        { transaction: t },
      );
      if (!entity) return;
      const p = entity.toProps();
      if (input.franchiseId != null && p.franchiseId !== input.franchiseId)
        return;
      if (input.franchiseeId != null && p.franchiseeId !== input.franchiseeId)
        return;
      if (p.status !== AgreementStatus.Approved) return; // already active / not eligible
      if (!entity.fullySigned) return;
      if (p.kind === AgreementKind.CI) return;
      const saved = await this.agreementRepo.save(entity.activate(), {
        transaction: t,
      });
      await this.agreementsEmitter.emitAgreementActivated(
        this.lifecycleEvent(saved.toProps()),
        t,
      );
    });
  }

  /**
   * Installment flow: the receivable plan's initial payable settled ->
   * APPROVED+signed installment agreement activates. Idempotent.
   */
  async activateOnInitialPayableCollected(input: {
    agreementId: number;
    franchiseId?: string | null;
    franchiseeId?: number | null;
  }): Promise<void> {
    await this.transactions.run(async (t) => {
      const entity = await this.agreementRepo.findByIdForUpdate(
        input.agreementId,
        { transaction: t },
      );
      if (!entity) return;
      const p = entity.toProps();
      if (input.franchiseId != null && p.franchiseId !== input.franchiseId)
        return;
      if (input.franchiseeId != null && p.franchiseeId !== input.franchiseeId)
        return;
      if (p.status !== AgreementStatus.Approved) return;
      if (!entity.fullySigned) return;
      if (p.kind === AgreementKind.CI) return;
      const terms = p.terms;
      if (!isFranchiseTerms(p.kind, terms) || terms.installment !== true) return;
      const saved = await this.agreementRepo.save(entity.activate(), {
        transaction: t,
      });
      await this.agreementsEmitter.emitAgreementActivated(
        this.lifecycleEvent(saved.toProps()),
        t,
      );
    });
  }

  /**
   * Franchisee-initiated activation for a zero-fee agreement. FRANCHISE and
   * PROGRAM agreements normally activate on payment capture; when the agreed
   * franchise fee is 0 there is nothing to collect, so the signed APPROVED
   * agreement activates directly. Idempotent when already ACTIVE.
   */
  async activateZeroFeeForFranchisee(agreementId: number, franchiseeId: number) {
    const savedProps = await this.transactions.run(async (t) => {
      const entity = await this.agreementRepo.findByIdForUpdate(agreementId, {
        transaction: t,
      });
      if (!entity || entity.toProps().franchiseeId !== franchiseeId) {
        throw new AgreementNotFoundError();
      }
      const p = entity.toProps();
      // Double-click / refresh safe: already in force means the job is done.
      if (p.status === AgreementStatus.Active) return p;
      // Same invariants the payment path enforces (non-CI, APPROVED, signed).
      entity.assertSignedForPayment();
      if (!entity.isZeroFee) {
        throw new AgreementNotZeroFeeError();
      }
      const saved = await this.agreementRepo.save(entity.activate(), {
        transaction: t,
      });
      const sp = saved.toProps();
      await this.agreementsEmitter.emitAgreementActivated(
        this.lifecycleEvent(sp),
        t,
      );
      return sp;
    });
    return this.plainFromProps(savedProps);
  }

  // ── renewal ────────────────────────────────────────────────────────────────

  /**
   * FRANCHISE/PROGRAM renewal: new APPROVED row superseding an EXPIRED
   * predecessor. The unpaid-items policy rides the ISSUED event — receivables
   * resolves the predecessor's frozen plan from it (no SUPERSEDED event fires
   * in this path; expire() already ran).
   */
  async renewAgreement(
    agreementId: number,
    adminId: number,
    dto: RenewAgreementDto,
    adminScope?: AdminJwtPayload,
  ) {
    const savedProps = await this.transactions.run(async (t) => {
      const predecessor = await this.agreementRepo.findByIdForUpdate(
        agreementId,
        { transaction: t },
      );
      if (!predecessor) throw new AgreementNotFoundError();
      const prev = predecessor.toProps();
      await this.assertAdminCanAccessFranchise(prev.franchiseId, adminScope);
      if (prev.kind === AgreementKind.CI) {
        throw new AgreementNotRenewableError(
          "Use the CI renewal endpoint for CI agreements",
        );
      }
      // DRAFT sits outside uq_agreements_current, so the database cannot stop a
      // second scheduled renewal being parked against the same predecessor —
      // and two would race at promotion time. Guard it here, under the
      // predecessor's row lock taken above.
      const existingRenewalId =
        await this.agreementRepo.findScheduledRenewalId(agreementId, {
          transaction: t,
        });
      if (existingRenewalId != null) {
        throw new AgreementNotRenewableError(
          `A renewal (#${existingRenewalId}) is already scheduled for this agreement`,
        );
      }
      const contentTemplateId = await this.lockedTemplateIdFor(
        prev.programId,
        AgreementOrigin.RENEWAL,
      );
      const renewal = AgreementEntity.renewFrom(predecessor, {
        terms: this.franchiseTermsFromInput(dto),
        tenure: dto.tenure,
        unpaidItemsPolicy: dto.unpaidItemsPolicy,
        cancelReason: dto.cancelReason ?? null,
        title: `${prev.kind === AgreementKind.FRANCHISE ? "Franchise" : "Program"} renewal — ${prev.title}`,
        contentTemplateId,
        createdBy: adminId,
      });
      const saved = await this.agreementRepo.createAgreement(renewal, {
        transaction: t,
      });
      const sp = saved.toProps();
      // A scheduled renewal is parked in DRAFT while the predecessor runs out
      // its term, so it is NOT yet issued. Emitting here would have receivables
      // build a payable plan immediately and bill the franchisee for a period
      // they have already paid for. AgreementExpiryService raises ISSUED when
      // it promotes the draft, which is the moment it becomes real.
      if (!saved.isScheduledRenewal) {
        const names = await this.scopeNames.resolve(sp.franchiseId, sp.programId);
        await this.agreementsEmitter.emitAgreementIssued(
          this.lifecycleEvent(sp, {
            unpaidItemsPolicy: dto.unpaidItemsPolicy,
            cancelReason: dto.cancelReason ?? null,
            franchiseName: names.franchiseName,
            programName: names.programName,
          }),
          t,
        );
      }
      return sp;
    });
    return this.plainFromProps(savedProps);
  }

  /**
   * CI renewal (no re-sign, product decision): supersede a live predecessor
   * FIRST (partial-unique ordering), then insert the ACTIVE renewal row with
   * inherited signatories.
   */
  async renewCiAgreement(
    agreementId: number,
    dto: RenewCiAgreementDto,
    adminId: number,
    adminScope?: AdminJwtPayload,
  ) {
    const savedProps = await this.transactions.run(async (t) => {
      const predecessor = await this.agreementRepo.findByIdForUpdate(
        agreementId,
        { transaction: t },
      );
      if (!predecessor) throw new AgreementNotFoundError();
      const prev = predecessor.toProps();
      await this.assertAdminCanAccessFranchise(prev.franchiseId, adminScope);
      if (prev.kind !== AgreementKind.CI) {
        throw new AgreementNotRenewableError(
          "Only CI agreements can be renewed through this endpoint",
        );
      }

      const renewal = AgreementEntity.renewFrom(predecessor, {
        tenure: dto.tenure,
        effectiveDate: new Date(dto.effectiveDate),
        unpaidItemsPolicy: dto.unpaidItemsPolicy ?? "carry",
        createdBy: adminId,
      });

      const wasLive =
        prev.status === AgreementStatus.Active ||
        prev.status === AgreementStatus.Suspended;
      if (wasLive) {
        await this.agreementRepo.save(predecessor.supersede(), {
          transaction: t,
        });
      }

      const saved = await this.agreementRepo.createAgreement(renewal, {
        transaction: t,
      });
      const sp = saved.toProps();

      if (wasLive) {
        await this.agreementsEmitter.emitAgreementSuperseded(
          this.lifecycleEvent(prev, {
            successorAgreementId: sp.id,
            unpaidItemsPolicy: dto.unpaidItemsPolicy ?? "carry",
          }),
          t,
        );
      }
      await this.agreementsEmitter.emitAgreementIssued(
        this.lifecycleEvent(sp, {
          unpaidItemsPolicy: dto.unpaidItemsPolicy ?? "carry",
        }),
        t,
      );
      await this.agreementsEmitter.emitAgreementActivated(
        this.lifecycleEvent(sp),
        t,
      );
      return sp;
    });
    return this.plainFromProps(savedProps);
  }

  // ── admin edit of an unsigned agreement ────────────────────────────────────

  /**
   * Admin correction of an agreement. Staff admins may edit only while it is
   * unsigned (DRAFT, or APPROVED before any required signature); a superadmin
   * may edit terms at ANY lifecycle point except SUPERSEDED/VOID (entity
   * override), plus the lifecycle dates (signedAt/activatedAt/expiresAt —
   * entity rejects those for staff). Mirrors PATCH /admin/franchise/:id: class-level admin guard,
   * staff scoping here, sparse patch. The fee plan the issuance listener
   * derived from the old terms is rebuilt in the same transaction when a
   * plan-relevant field changes on an issued (APPROVED) agreement; once the
   * agreement is ACTIVE the plan has settled items and is immutable — a
   * superadmin term edit there changes the terms of record but never the
   * already-derived receivable items.
   */
  async adminUpdateUnsignedDetails(
    agreementId: number,
    dto: UpdateAgreementDetailsDto,
    admin: AdminJwtPayload,
  ) {
    const savedProps = await this.transactions.run(async (t) => {
      const entity = await this.agreementRepo.findByIdForUpdate(agreementId, {
        transaction: t,
      });
      if (!entity) throw new AgreementNotFoundError();
      const props = entity.toProps();
      await this.assertAdminCanAccessFranchise(props.franchiseId, admin);
      if (props.kind === AgreementKind.CI) {
        throw new ErrorException(
          "BAD_REQUEST",
          "CI agreement terms are managed from the course-instructor flows",
        );
      }

      const termsTouched =
        dto.franchiseFee !== undefined ||
        dto.monthlyFee !== undefined ||
        dto.royalty !== undefined ||
        dto.materialCost !== undefined ||
        dto.kitCost !== undefined ||
        dto.ciShare !== undefined ||
        dto.franchiseShare !== undefined ||
        dto.gstFranchiseFee !== undefined ||
        dto.gstRoyalty !== undefined ||
        dto.gstMaterialCost !== undefined ||
        dto.installment !== undefined ||
        dto.installmentMonths !== undefined ||
        dto.downPayment !== undefined;

      let terms: FranchiseTerms | undefined;
      if (termsTouched) {
        const current = props.terms as FranchiseTerms;
        const installment = dto.installment ?? current.installment;
        terms = this.franchiseTermsFromInput({
          franchiseFee: dto.franchiseFee ?? current.franchiseFee,
          monthlyFee: dto.monthlyFee ?? current.monthlyFee,
          royalty: dto.royalty ?? current.royalty,
          materialCost: dto.materialCost ?? current.materialCost,
          kitCost: dto.kitCost ?? current.kitCost,
          ciShare: dto.ciShare ?? current.ciShare,
          franchiseShare: dto.franchiseShare ?? current.franchiseShare,
          gstFranchiseFee: dto.gstFranchiseFee ?? current.gst.franchiseFee,
          gstRoyalty: dto.gstRoyalty ?? current.gst.royalty,
          gstMaterialCost: dto.gstMaterialCost ?? current.gst.materialCost,
          installment,
          // Plan-shape fields only mean something on an installment plan.
          installmentMonths: installment
            ? (dto.installmentMonths ?? current.installmentMonths)
            : null,
          downPayment: installment
            ? (dto.downPayment ?? current.downPayment)
            : null,
        });
      }

      const saved = await this.agreementRepo.save(
        entity.editUnsignedDetails(
          {
            title: dto.title?.trim() || undefined,
            notes:
              dto.notes !== undefined ? dto.notes.trim() || null : undefined,
            tenure: dto.tenure,
            terms,
            signedAt:
              dto.signedAt !== undefined ? new Date(dto.signedAt) : undefined,
            activatedAt:
              dto.activatedAt !== undefined
                ? new Date(dto.activatedAt)
                : undefined,
            expiresAt:
              dto.expiresAt !== undefined ? new Date(dto.expiresAt) : undefined,
          },
          admin.sub,
          { superAdminOverride: this.isSuperAdmin(admin) },
        ),
        { transaction: t },
      );
      const sp = saved.toProps();

      // DRAFTs have no plan yet (it is derived at issuance); for an issued
      // agreement, resync the plan when a plan-relevant field changed.
      const planTouched =
        dto.franchiseFee !== undefined ||
        dto.installment !== undefined ||
        dto.installmentMonths !== undefined ||
        dto.downPayment !== undefined ||
        dto.gstFranchiseFee !== undefined;
      if (planTouched && sp.status === AgreementStatus.Approved) {
        await this.receivables.rebuildPlanForEditedTerms(
          this.plainFromProps(sp),
          { adminId: admin.sub, transaction: t },
        );
      }
      return sp;
    });
    return this.plainFromProps(savedProps);
  }

  // ── suspend / reactivate / void (kind-agnostic) ────────────────────────────

  async suspendAgreement(
    agreementId: number,
    adminId: number,
    reason?: string | null,
    adminScope?: AdminJwtPayload,
  ) {
    const savedProps = await this.transactions.run(async (t) => {
      const entity = await this.agreementRepo.findByIdForUpdate(agreementId, {
        transaction: t,
      });
      if (!entity) throw new AgreementNotFoundError();
      await this.assertAdminCanAccessFranchise(
        entity.toProps().franchiseId,
        adminScope,
      );
      const saved = await this.agreementRepo.save(
        entity.suspend(adminId, reason ?? null),
        { transaction: t },
      );
      const sp = saved.toProps();
      await this.agreementsEmitter.emitAgreementSuspended(
        this.lifecycleEvent(sp, { reason: reason ?? null }),
        t,
      );
      return sp;
    });
    return this.plainFromProps(savedProps);
  }

  async reactivateAgreement(
    agreementId: number,
    adminId: number,
    adminScope?: AdminJwtPayload,
  ) {
    const savedProps = await this.transactions.run(async (t) => {
      const entity = await this.agreementRepo.findByIdForUpdate(agreementId, {
        transaction: t,
      });
      if (!entity) throw new AgreementNotFoundError();
      await this.assertAdminCanAccessFranchise(
        entity.toProps().franchiseId,
        adminScope,
      );
      const saved = await this.agreementRepo.save(entity.reactivate(adminId), {
        transaction: t,
      });
      const sp = saved.toProps();
      await this.agreementsEmitter.emitAgreementReactivated(
        this.lifecycleEvent(sp),
        t,
      );
      return sp;
    });
    return this.plainFromProps(savedProps);
  }

  async voidAgreement(
    agreementId: number,
    adminId: number,
    input: {
      reason?: string | null;
      unpaidItemsPolicy?: UnpaidItemsPolicy | null;
      cancelReason?: string | null;
      /**
       * Void-with-carry (CI ownership transfer): unsettled items of the voided
       * agreement's plan are prepended onto this agreement's plan instead of
       * cancelled. Only meaningful with unpaidItemsPolicy: "carry".
       */
      successorAgreementId?: number | null;
    } = {},
    adminScope?: AdminJwtPayload,
  ) {
    const savedProps = await this.transactions.run(async (t) => {
      const entity = await this.agreementRepo.findByIdForUpdate(agreementId, {
        transaction: t,
      });
      if (!entity) throw new AgreementNotFoundError();
      await this.assertAdminCanAccessFranchise(
        entity.toProps().franchiseId,
        adminScope,
      );
      const saved = await this.agreementRepo.save(
        entity.voidAgreement(
          adminId,
          input.reason ?? null,
          input.unpaidItemsPolicy ?? null,
        ),
        { transaction: t },
      );
      const sp = saved.toProps();
      await this.agreementsEmitter.emitAgreementVoided(
        this.lifecycleEvent(sp, {
          reason: input.reason ?? null,
          unpaidItemsPolicy: input.unpaidItemsPolicy ?? "cancel",
          cancelReason: input.cancelReason ?? input.reason ?? null,
          successorAgreementId: input.successorAgreementId ?? null,
        }),
        t,
      );
      return sp;
    });
    return this.plainFromProps(savedProps);
  }

  // ── admin-setup back-fill ports ────────────────────────────────────────────

  /**
   * Back-fill an already-operating partner: genuine APPROVED row signed via
   * the real entity transitions at the historical date. Emits ISSUED with
   * backfill=true (receivables skips auto-plan creation; the setup service
   * builds the plan + historical payments explicitly).
   */
  async createBackSignedAgreement(
    input: {
      kind: AgreementKind;
      franchiseId: string;
      franchiseeId: number;
      programId: number | null;
      courseInstructorId?: number | null;
      title: string;
      terms: FranchiseTerms | CiTerms;
      tenure: number;
      signedAt: Date;
      materialsDispatched?: boolean;
      createdBy?: number | null;
    },
    t: Transaction,
  ): Promise<AgreementProps> {
    const contentTemplateId = await this.lockedTemplateIdFor(
      input.programId,
      AgreementOrigin.NEW,
    );
    let entity = AgreementEntity.createApproved({
      kind: input.kind,
      franchiseId: input.franchiseId,
      franchiseeId: input.franchiseeId,
      programId: input.programId,
      courseInstructorId: input.courseInstructorId ?? null,
      title: input.title,
      contentTemplateId,
      terms: input.terms,
      tenure: input.tenure,
      createdBy: input.createdBy ?? null,
    });
    // Replay the real signing transitions at the historical date.
    for (const signatory of entity
      .toProps()
      .signatories.filter((s) => s.isRequired)
      .sort((a, b) => a.signOrder - b.signOrder)) {
      const sp = signatory.toProps();
      entity = entity.sign(sp.role, sp.signerId ?? input.franchiseeId, {
        signedAt: input.signedAt,
      }).entity;
    }
    if (input.materialsDispatched) {
      const props = entity.toProps();
      entity = AgreementEntity.reconstitute({
        ...props,
        materialsDispatched: true,
        materialsDispatchedAt: input.signedAt,
      });
    }
    const saved = await this.agreementRepo.createAgreement(entity, {
      transaction: t,
    });
    const sp = saved.toProps();
    await this.agreementsEmitter.emitAgreementIssued(
      this.lifecycleEvent(sp, { backfill: true }),
      t,
    );
    return sp;
  }

  /** Promote a back-signed agreement to ACTIVE (setup flows only). */
  async activateBackfilled(
    agreementId: number,
    t: Transaction,
    activatedAt?: Date,
  ): Promise<AgreementProps> {
    const entity = await this.agreementRepo.findByIdForUpdate(agreementId, {
      transaction: t,
    });
    if (!entity) throw new AgreementNotFoundError();
    if (entity.status === AgreementStatus.Active) return entity.toProps();
    const saved = await this.agreementRepo.save(
      entity.activate(activatedAt ?? new Date()),
      { transaction: t },
    );
    const sp = saved.toProps();
    await this.agreementsEmitter.emitAgreementActivated(
      this.lifecycleEvent(sp, { backfill: true }),
      t,
    );
    return sp;
  }

  // ── content resolution ─────────────────────────────────────────────────────

  async getResolvedAgreementContentForFranchisee(
    agreementId: number,
    franchiseeId: number,
  ): Promise<AgreementContent | null> {
    const record = await this.getAgreementForFranchisee(
      agreementId,
      franchiseeId,
    );
    return this.resolveAgreementContent(record);
  }

  async getResolvedAgreementContentForAdmin(
    agreementId: number,
    admin?: AdminJwtPayload,
  ): Promise<AgreementContent | null> {
    const record = await this.getAgreementForAdmin(agreementId, admin);
    return this.resolveAgreementContent(record);
  }

  /** Resolve content for the instructor's own CI agreement. */
  async getResolvedAgreementContentForInstructor(
    agreementId: number,
    instructorId: number,
  ): Promise<AgreementContent | null> {
    const entity = await this.agreementRepo.findEntityByIdForInstructor(
      agreementId,
      instructorId,
    );
    if (!entity) throw new AgreementNotFoundError();
    return this.resolveAgreementContent(this.plainFromProps(entity.toProps()));
  }
}
