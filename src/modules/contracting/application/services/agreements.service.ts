import { Injectable } from "@nestjs/common";
import { Transaction } from "@sequelize/core";
import { AgreementRepository } from "../../infrastructure/repositories/agreement.repository";
import {
  AgreementEntity,
  AgreementProps,
} from "../../domain/entities/agreement.entity";
import {
  AgreementStatus,
  AgreementType,
  PaymentType,
} from "@shared/enums/domain.enums";
import { FranchiseRepository } from "../../../franchise-network/infrastructure/repositories/franchise.repository";
import { FranchiseePaymentRepository } from "../../../billing/infrastructure/repositories/franchisee-payment.repository";
import { FranchiseeSignatureService } from "../../../partner-identity/application/services/franchisee-signature.service";
import { TransactionService } from "@infra/database/transaction.service";
import { ErrorException } from "@shared/errors/error-exception";
import type { AdminJwtPayload } from "@infra/auth/auth.types";
import { AgreementNotFoundError } from "../../contracting.errors";
import {
  AgreementIssuedEvent,
  AgreementSignedEvent,
  CIAgreementIssuedEvent,
} from "@shared/events/domain-events.classes";
import { AgreementsEventEmitter } from "../../events/agreements.emitter";
import { AgreementSignatureAuditService } from "./agreement-signature-audit.service";
import { ListQueryDto } from "@shared/pagination/pagination.dto";
import {
  AdminSetDraftAgreementTermsInput,
  BulkCreateDraftAgreementsRow,
  CreateDraftAgreementApplicationInput,
  CreateDraftAgreementInput,
  CreateOrUpdateDraftWithTermsInput,
  LinkPaymentOnVerifiedFeePaymentInput,
  SubmitAgreementSignatureInput,
} from "../dto/agreements-service.inputs";
import { RenewProgramAgreementDto } from "../dto/renew-program-agreement.dto";
import { ProgramAgreementTemplateReadFacade } from "@academic-catalog/application/services/program-agreement-template-read.facade";
import { AgreementContentResolverService } from "./agreement-content-resolver.service";
import type {
  AgreementContent,
  AgreementTemplateKind,
} from "@shared/types/agreement-content";

@Injectable()
export class AgreementsService {
  constructor(
    private readonly agreementRepo: AgreementRepository,
    private readonly franchiseRepo: FranchiseRepository,
    private readonly franchiseePaymentRepo: FranchiseePaymentRepository,
    private readonly agreementsEmitter: AgreementsEventEmitter,
    private readonly franchiseeSignature: FranchiseeSignatureService,
    private readonly transactions: TransactionService,
    private readonly signatureAudit: AgreementSignatureAuditService,
    private readonly agreementTemplates: ProgramAgreementTemplateReadFacade,
    private readonly contentResolver: AgreementContentResolverService,
  ) {}

  private agreementTemplateKind(type: AgreementType): AgreementTemplateKind {
    return type === AgreementType.RENEWAL ? "RENEWAL" : "INITIAL";
  }

  /** Current template VERSION (program-specific or global default) to LOCK onto a new agreement at creation. */
  private async lockedTemplateIdFor(
    programId: number | null,
    type: AgreementType,
  ): Promise<number | null> {
    const tpl = await this.agreementTemplates.getCurrentOrDefault(
      programId,
      this.agreementTemplateKind(type),
    );
    return tpl ? tpl.id : null;
  }

  /**
   * Resolve an agreement's legal document ON DEMAND from its locked template
   * version (falling back to the program's current/default template). The
   * agreement is associated with an immutable template VERSION row rather than
   * storing a per-agreement copy. Returns null when no template exists.
   */
  private async resolveAgreementContent(
    props: AgreementProps,
  ): Promise<AgreementContent | null> {
    const kind = this.agreementTemplateKind(props.type);
    const template =
      (props.contentTemplateId != null
        ? await this.agreementTemplates.getVersion(props.contentTemplateId)
        : null) ??
      (await this.agreementTemplates.getCurrentOrDefault(props.programId, kind));
    if (!template) return null;
    return this.contentResolver.resolve(template.content, props);
  }

  /** Returns true when an active (non-Void, non-Expired) NEW_FRANCHISE or NEW_PROGRAM
   *  agreement already exists for the given franchise + program. */
  async hasActiveAgreementForProgram(
    franchiseId: string,
    programId: number,
  ): Promise<boolean> {
    const existing = await this.agreementRepo.findActiveByFranchiseAndProgram(
      franchiseId,
      programId,
    );
    return existing !== null;
  }

  /**
   * Resolve `agreement.programId` for a given (franchiseId, agreementId) pair.
   * Used by program-scoped list endpoints (students/CIs/orders) to translate the
   * UI's "active agreement" scope into a programId filter. Throws if the
   * agreement is missing, belongs to a different franchise, or has no programId.
   */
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

  /**
   * Confirm the given programId is one this franchise has an active
   * (NEW_FRANCHISE or NEW_PROGRAM, non-Void) agreement for. Use this when the
   * client sends `programId` directly (post-Zustand migration) — we still must
   * verify the franchise actually owns access to it, otherwise any franchisee
   * could read another franchise's data by guessing programIds.
   *
   * Throws FORBIDDEN if no such agreement exists.
   */
  async assertProgramAccessForFranchise(
    franchiseId: string,
    programId: number,
  ): Promise<void> {
    const existing = await this.agreementRepo.findActiveByFranchiseAndProgram(
      franchiseId,
      programId,
    );
    if (!existing) {
      throw new ErrorException("FORBIDDEN");
    }
  }

  /**
   * Single helper for franchise list endpoints in the transition window:
   * accepts whichever the frontend sent — programId (new) or agreementId
   * (legacy) — and returns the validated programId.
   *
   * - If `programId` is provided, validate franchise access and return it.
   * - Else if `agreementId` is provided, resolve to programId.
   * - Else returns null (caller decides whether to reject or list-all).
   */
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

  private isSuperAdmin(admin?: AdminJwtPayload): boolean {
    return admin?.adminRole === "super";
  }

  private async getVisibleFranchiseIdsForAdmin(
    admin?: AdminJwtPayload,
  ): Promise<string[] | null> {
    if (!admin || this.isSuperAdmin(admin)) return null;

    const page = await this.franchiseRepo.findAllPaginated(
      { page: 1, limit: 10_000 },
      { assignedAdminId: admin.sub },
    );
    return page.rows.map((franchise) => franchise.id);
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

  private feePaymentTypes(): PaymentType[] {
    return [
      PaymentType.FRANCHISE_FEE,
      PaymentType.PROGRAM_FEE,
      PaymentType.RENEWAL_FEE,
    ];
  }

  private async resolveFeePaymentForAgreementSign(
    franchiseId: string,
    agreementId: number,
    pendingSince: Date,
  ): Promise<number | null> {
    const rows =
      await this.franchiseePaymentRepo.findCompletedFeesForAgreementResolution(
        franchiseId,
        this.feePaymentTypes(),
      );

    // Installment payments are tied to a `receivable_items` row (their own
    // paymentId column lives on the item). They must NEVER be linked to the
    // agreement's `paymentId` — doing so would flip the agreement to `Valid`
    // here, before sign-and-pay is actually complete, blocking the franchisee
    // from completing the payment step. Lump-sum fee payments have a null
    // `receivableItemId` on the row AND in the acquirer JSON.
    const isLumpSumFeeRow = (row: (typeof rows)[number]): boolean => {
      if (
        (row as { receivableItemId?: number | null }).receivableItemId != null
      ) {
        return false;
      }
      const d = row.acquirerData as { receivableItemId?: number } | null;
      if (d?.receivableItemId != null) return false;
      return true;
    };

    for (const row of rows) {
      if (!isLumpSumFeeRow(row)) continue;
      const d = row.acquirerData as { agreementId?: number } | null;
      if (d?.agreementId === agreementId) return row.id;
    }

    const sinceMs = pendingSince.getTime();
    for (const row of rows) {
      if (!isLumpSumFeeRow(row)) continue;
      const d = row.acquirerData as {
        agreementId?: number;
        payrollId?: number;
      } | null;
      if (
        row.type === PaymentType.PROGRAM_FEE &&
        d?.payrollId != null &&
        d?.agreementId == null
      ) {
        continue;
      }
      const t = row.paidAt?.getTime();
      if (t != null && t >= sinceMs) return row.id;
    }
    return null;
  }

  private toPlain(props: AgreementProps) {
    return { ...props };
  }

  /**
   * Admin sets terms: create or update a Draft agreement with payroll columns (replaces franchise_payroll).
   */
  async createOrUpdateDraftWithTerms(input: CreateOrUpdateDraftWithTermsInput) {
    const tenure = input.tenure > 0 ? input.tenure : 12;
    const existing = await this.agreementRepo.findLatestDraftEntityForFranchise(
      input.franchiseId,
      input.programId,
    );
    if (existing) {
      const merged = existing.updateTerms(
        {
          programId: input.programId,
          franchiseFee: input.franchiseFee,
          monthlyFee: input.monthlyFee,
          materialCost: input.materialCost,
          kitCost: input.kitCost,
          royalty: input.royalty,
          ciShare: input.ciShare,
          franchiseShare: input.franchiseShare,
          gstFranchiseFee: input.gstFranchiseFee,
          gstRoyalty: input.gstRoyalty,
          gstMaterialCost: input.gstMaterialCost,
          installment: input.installment,
          tenure,
          expiresAt: null,
        },
        input.adminId,
      );
      const saved = await this.agreementRepo.save(merged);
      return this.toPlain(saved.toProps());
    }

    const contentTemplateId = await this.lockedTemplateIdFor(
      input.programId,
      AgreementType.NEW_FRANCHISE,
    );
    const entity = AgreementEntity.create({
      type: AgreementType.NEW_FRANCHISE,
      contentTemplateId,
      franchiseId: input.franchiseId,
      franchiseeId: input.franchiseeId,
      programId: input.programId,
      title: `Franchise agreement ${input.franchiseId}`,
      notes: null,
      metadata: null,
      tenure,
      expiresAt: null,
      franchiseFee: input.franchiseFee,
      monthlyFee: input.monthlyFee,
      materialCost: input.materialCost,
      kitCost: input.kitCost,
      royalty: input.royalty,
      ciShare: input.ciShare,
      franchiseShare: input.franchiseShare,
      gstFranchiseFee: input.gstFranchiseFee,
      gstRoyalty: input.gstRoyalty,
      gstMaterialCost: input.gstMaterialCost,
      installment: input.installment,
      createdBy: input.adminId,
    });
    const saved = await this.agreementRepo.createWithProgram(entity);
    return this.toPlain(saved.toProps());
  }

  /**
   * Admin: set payroll terms on a specific draft agreement row (by agreement PK).
   */
  async adminSetTermsOnDraftAgreement(
    agreementId: number,
    adminId: number,
    dto: AdminSetDraftAgreementTermsInput,
    adminScope?: AdminJwtPayload,
  ) {
    const entity = await this.agreementRepo.findEntityById(agreementId);
    if (!entity) throw new AgreementNotFoundError();
    const p = entity.toProps();
    await this.assertAdminCanAccessFranchise(p.franchiseId, adminScope);
    if (p.status !== AgreementStatus.Draft) {
      throw new ErrorException(
        "INVALID_STATE",
        "Terms can only be set on draft agreements",
      );
    }
    const programId = p.programId ?? dto.programId;
    return this.createOrUpdateDraftWithTerms({
      franchiseId: p.franchiseId,
      franchiseeId: p.franchiseeId,
      programId,
      franchiseFee: dto.franchiseFee,
      monthlyFee: dto.monthlyFee,
      materialCost: dto.materialCost,
      kitCost: dto.kitCost,
      royalty: dto.royalty,
      ciShare: dto.ciShare,
      franchiseShare: dto.franchiseShare,
      gstFranchiseFee: dto.gstFranchiseFee,
      gstRoyalty: dto.gstRoyalty,
      gstMaterialCost: dto.gstMaterialCost,
      installment: dto.installment,
      tenure: dto.tenure,
      adminId,
    });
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
    const p = draft.toProps();
    if (p.franchiseFee == null || Number(p.franchiseFee) <= 0) return null;
    return this.toPlain(p);
  }

  /** @deprecated Use getExistingDraftForApprovedFranchise â€” kept for listener compatibility */
  async createDraftForFranchise(
    franchiseId: string,
    programId: number,
    _tenureMonths: number,
  ) {
    return this.getExistingDraftForApprovedFranchise(franchiseId, programId);
  }

  async createDraft(
    input: CreateDraftAgreementInput,
    adminScope?: AdminJwtPayload,
  ) {
    await this.assertAdminCanAccessFranchise(input.franchiseId, adminScope);
    const entity = AgreementEntity.create({
      type: input.type,
      franchiseId: input.franchiseId,
      franchiseeId: input.franchiseeId,
      programId: input.programId,
      title: input.title,
      notes: input.notes ?? null,
      metadata: null,
      tenure: null,
      expiresAt: null,
      createdBy: input.createdBy,
    });
    const saved = await this.agreementRepo.createWithProgram(entity);
    return this.toPlain(saved.toProps());
  }

  /**
   * Create an agreement directly in `Approved` status with all terms filled
   * in. Used by the program-request approval flow, which now creates the
   * agreement in the same transaction as the request status change — no
   * separate Draft step.
   *
   * Also fires the AgreementIssued event so receivables / notifications
   * trigger as if the agreement had just been "sent for signature" under
   * the old flow.
   */
  async createApprovedForProgramRequest(input: {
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
    createdBy: number;
  }): Promise<AgreementProps> {
    const tenure = input.tenure > 0 ? input.tenure : 12;
    const contentTemplateId = await this.lockedTemplateIdFor(
      input.programId,
      AgreementType.NEW_PROGRAM,
    );
    const entity = AgreementEntity.createApproved({
      type: AgreementType.NEW_PROGRAM,
      contentTemplateId,
      franchiseId: input.franchiseId,
      franchiseeId: input.franchiseeId,
      programId: input.programId,
      title: input.title,
      tenure,
      expiresAt: null,
      franchiseFee: input.franchiseFee,
      monthlyFee: input.monthlyFee,
      materialCost: input.materialCost,
      kitCost: input.kitCost,
      royalty: input.royalty,
      ciShare: input.ciShare,
      franchiseShare: input.franchiseShare,
      gstFranchiseFee: input.gstFranchiseFee,
      gstRoyalty: input.gstRoyalty,
      gstMaterialCost: input.gstMaterialCost,
      installment: input.installment,
      createdBy: input.createdBy,
    });
    const saved = await this.agreementRepo.createWithProgram(entity);
    const props = saved.toProps();
    await this.agreementsEmitter.emitAgreementIssued(
      new AgreementIssuedEvent(props.id, props.franchiseId, props.franchiseeId),
    );
    return this.toPlain(props);
  }

  /**
   * Legacy admin endpoint that used to transition `Draft → PendingSignature`.
   * Post-refactor, agreements are born `Approved` directly (see
   * `createApproved` on the entity and the program-request approval flow), so
   * this method is now a thin compatibility shim: it loads the row, fills in
   * terms from the existing draft fields, and transitions `Draft → Approved`
   * by calling `entity.approve`. The AgreementIssued event still fires so
   * downstream listeners (receivables, notifications) get the same trigger.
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
    // If already past Draft (admin already approved through new flow), no-op.
    if (props.status !== AgreementStatus.Draft) {
      return this.toPlain(props);
    }
    if (props.programId == null) {
      throw new ErrorException("INVALID_STATE", "Draft missing programId");
    }
    const next = entity.approve(
      {
        programId: props.programId,
        franchiseFee: props.franchiseFee ?? 0,
        monthlyFee: props.monthlyFee ?? 0,
        materialCost: props.materialCost ?? 0,
        kitCost: props.kitCost ?? 0,
        royalty: props.royalty ?? 0,
        ciShare: props.ciShare ?? 0,
        franchiseShare: props.franchiseShare ?? 0,
        gstFranchiseFee: props.gstFranchiseFee ?? false,
        gstRoyalty: props.gstRoyalty ?? false,
        gstMaterialCost: props.gstMaterialCost ?? false,
        installment: props.installment ?? false,
        tenure: props.tenure ?? 12,
        expiresAt: props.expiresAt,
      },
      adminId,
    );
    const saved = await this.agreementRepo.save(next);
    const savedProps = saved.toProps();
    await this.agreementsEmitter.emitAgreementIssued(
      new AgreementIssuedEvent(
        savedProps.id,
        savedProps.franchiseId,
        savedProps.franchiseeId,
      ),
    );
    return this.toPlain(savedProps);
  }

  async listForFranchisee(franchiseeId: number, query: ListQueryDto = {}) {
    const franchiseId = query.franchiseId;
    const page = await this.agreementRepo.findPaginatedForFranchisee(
      franchiseeId,
      query,
      franchiseId != null && franchiseId !== "" ? franchiseId : undefined,
    );
    return {
      rows: page.rows.map((p) => this.toPlain(p)),
      total: page.total,
      page: page.page,
      limit: page.limit,
    };
  }

  async listForAdmin(query: ListQueryDto = {}, admin?: AdminJwtPayload) {
    const visibleFranchiseIds =
      await this.getVisibleFranchiseIdsForAdmin(admin);
    const page = await this.agreementRepo.findPaginatedForAdmin(
      query,
      visibleFranchiseIds ?? undefined,
    );
    return {
      rows: page.rows.map((p) => this.toPlain(p)),
      total: page.total,
      page: page.page,
      limit: page.limit,
    };
  }

  async getAgreementForAdmin(agreementId: number, admin?: AdminJwtPayload) {
    const entity = await this.agreementRepo.findEntityById(agreementId);
    if (!entity) throw new AgreementNotFoundError();
    await this.assertAdminCanAccessFranchise(
      entity.toProps().franchiseId,
      admin,
    );
    return this.toPlain(entity.toProps());
  }

  async updateFranchiseeSignatureOnly(
    agreementId: number,
    franchiseeId: number,
    uploadedPath: string,
  ): Promise<void> {
    const entity = await this.agreementRepo.findEntityByIdForFranchisee(
      agreementId,
      franchiseeId,
    );
    if (!entity) throw new AgreementNotFoundError();
    await this.franchiseeSignature.replaceSignature(franchiseeId, uploadedPath);
  }

  async getAgreementForFranchisee(agreementId: number, franchiseeId: number) {
    const entity = await this.agreementRepo.findEntityByIdForFranchisee(
      agreementId,
      franchiseeId,
    );
    if (!entity) throw new AgreementNotFoundError();
    return this.toPlain(entity.toProps());
  }

  async listCiAgreementsForFranchisee(
    franchiseeId: number,
    query: ListQueryDto = {},
  ) {
    return this.agreementRepo.findCiAgreementsForFranchiseePaginated(
      franchiseeId,
      query,
    );
  }

  async getLatestCiAgreementForInstructor(instructorId: number) {
    return this.agreementRepo.findLatestCiAgreementByInstructor(instructorId);
  }

  async isCourseInstructorCurrentlyValid(
    instructorId: number,
    asOf: Date = new Date(),
  ): Promise<boolean> {
    const agreement =
      await this.agreementRepo.findLatestSignedCiAgreementByInstructor(
        instructorId,
      );
    if (!agreement) return false;
    if (!agreement.expiresAt) return false;
    return asOf <= agreement.expiresAt;
  }

  /** @deprecated Dead code — no callers. Kept for compilation; remove in a follow-up. */
  async issueCiAgreementFromApproval(input: {
    instructorId: number;
    instructorCode: string;
    franchiseId: string;
    franchiseeId: number;
    programId: number;
    title?: string;
  }) {
    const existing = await this.agreementRepo.findLatestCiAgreementByInstructor(
      input.instructorId,
    );
    if (existing) return existing;
    const created = await this.agreementRepo.createCiAgreement({
      franchiseId: input.franchiseId,
      franchiseeId: input.franchiseeId,
      programId: input.programId,
      instructorId: input.instructorId,
      title: input.title ?? `Course Instructor Agreement ${input.instructorId}`,
    });
    await this.agreementsEmitter.emitCiAgreementIssued(
      new CIAgreementIssuedEvent(
        created.id,
        input.instructorId,
        input.instructorCode,
        input.franchiseId,
        input.franchiseeId,
        input.programId,
      ),
    );
    return created;
  }

  /** Billing: load agreement for payment initiation (franchisee-scoped). */
  async getAgreementForPayment(
    agreementId: number,
    franchiseeId: number,
  ): Promise<AgreementProps | null> {
    const entity = await this.agreementRepo.findEntityByIdForFranchisee(
      agreementId,
      franchiseeId,
    );
    return entity ? entity.toProps() : null;
  }

  /**
   * Pay-after-sign: link verified fee payment to an Approved+signed agreement
   * with no paymentId yet, transitioning it to `Valid`. Idempotent no-op on
   * mismatch (matches the listener-side guards in the billing flow).
   */
  async linkPaymentOnVerifiedFeePayment(
    input: LinkPaymentOnVerifiedFeePaymentInput,
  ): Promise<void> {
    const entity = await this.agreementRepo.findEntityById(input.agreementId);
    if (!entity) return;
    const p = entity.toProps();
    if (
      p.franchiseId !== input.franchiseId ||
      p.franchiseeId !== input.franchiseeId
    )
      return;
    // Only an Approved + signed agreement is eligible for payment linkage.
    if (p.status !== AgreementStatus.Approved) return;
    if (!p.signed) return;
    if (p.paymentId != null) return;
    const next = entity.linkPayment(input.paymentId);
    await this.agreementRepo.save(next);
  }

  /**
   * Installment-flow counterpart to `linkPaymentOnVerifiedFeePayment`. When
   * the receivable plan's initial payable is collected, the agreement should
   * transition `Approved → Valid` even though no single paymentId belongs to
   * the agreement (each receivable item carries its own). Idempotent on
   * already-Valid agreements.
   */
  async activateAgreementOnInstallmentInitialPayment(input: {
    agreementId: number;
    franchiseId: string;
    franchiseeId: number;
  }): Promise<void> {
    const entity = await this.agreementRepo.findEntityById(input.agreementId);
    if (!entity) return;
    const p = entity.toProps();
    if (
      p.franchiseId !== input.franchiseId ||
      p.franchiseeId !== input.franchiseeId
    )
      return;
    if (p.status === AgreementStatus.Valid) return;
    if (p.status !== AgreementStatus.Approved) return;
    if (!p.signed) return;
    if (p.installment !== true) return;
    const next = entity.activateOnInstallmentInitialPayment();
    await this.agreementRepo.save(next);
  }

  async getSignedAgreementsDescForFranchise(
    franchiseId: string,
  ): Promise<AgreementProps[]> {
    return this.agreementRepo.findSignedAgreementsForFranchiseDesc(franchiseId);
  }

  /**
   * Latest NEW_FRANCHISE agreement (regardless of status). Used by the
   * operational-access guard — the agreement IS the lifecycle, so its status
   * tells us whether to gate the portal.
   */
  async getMainAgreementForFranchise(
    franchiseId: string,
  ): Promise<AgreementProps | null> {
    return this.agreementRepo.findMainAgreementForFranchise(franchiseId);
  }

  /**
   * Count of the franchise's in-force (`Valid`) agreements, excluding CI
   * agreements. This is the derived operational signal that replaces the old
   * `franchise.status === Active` flag — surfaced to the UI as
   * "N valid agreement(s)".
   */
  async countValidAgreementsForFranchise(franchiseId: string): Promise<number> {
    return this.agreementRepo.countValidForFranchise(franchiseId);
  }

  /** Entity load for the franchise-kit dispatch guard (admin-guarded route in order-management). */
  async getAgreementEntityById(
    agreementId: number,
  ): Promise<AgreementEntity | null> {
    return this.agreementRepo.findEntityById(agreementId);
  }

  /**
   * Race-safe one-time claim of the free franchise kit dispatch — succeeds
   * only while `franchiseKitOrderId` is still NULL.
   */
  async claimFranchiseKitDispatch(
    agreementId: number,
    orderId: number,
  ): Promise<boolean> {
    return this.agreementRepo.claimFranchiseKitDispatch(agreementId, orderId);
  }

  /**
   * Count of operational franchises (≥1 Valid, non-CI agreement) — for admin
   * dashboards. `franchiseIds` undefined → all; empty → none; else scoped.
   */
  async countOperationalFranchises(franchiseIds?: string[]): Promise<number> {
    return this.agreementRepo.countDistinctFranchisesWithValidAgreement(
      franchiseIds,
    );
  }

  async getLatestSignedForFranchiseProgram(
    franchiseId: string,
    programId: number,
  ): Promise<AgreementProps | null> {
    return this.agreementRepo.findLatestSignedForFranchiseProgram(
      franchiseId,
      programId,
    );
  }

  async listAgreementsByFranchiseIds(
    franchiseIds: string[],
  ): Promise<AgreementProps[]> {
    return this.agreementRepo.findAllByFranchiseIdsForAdmin(franchiseIds);
  }

  async listPendingAgreementsForFranchisee(
    franchiseId: string,
    franchiseeId: number,
  ): Promise<AgreementProps[]> {
    return this.agreementRepo.findPendingForFranchisee(
      franchiseId,
      franchiseeId,
    );
  }

  async findLatestDraftPropsForFranchise(
    franchiseId: string,
  ): Promise<AgreementProps | null> {
    return this.agreementRepo.findLatestDraftForFranchise(franchiseId);
  }

  async findLatestDraftPropsForFranchiseProgram(
    franchiseId: string,
    programId: number,
  ): Promise<AgreementProps | null> {
    return this.agreementRepo.findLatestDraftForFranchiseProgram(
      franchiseId,
      programId,
    );
  }

  async bulkCreateDraftAgreements(
    rows: BulkCreateDraftAgreementsRow[],
    t: Transaction,
  ): Promise<void> {
    return this.agreementRepo.bulkCreateDraftsForPrograms(rows, t);
  }

  async createDraftAgreementApplication(
    input: CreateDraftAgreementApplicationInput,
    t: Transaction,
  ): Promise<AgreementProps> {
    return this.agreementRepo.createDraftNewFranchiseApplication(input, t);
  }

  async createRenewalAgreement(
    franchiseId: string,
    adminId: number,
    tenureOverride?: number,
    adminScope?: AdminJwtPayload,
  ) {
    await this.assertAdminCanAccessFranchise(franchiseId, adminScope);
    const f = await this.franchiseRepo.findById(franchiseId);
    if (!f) throw new ErrorException("FRANCHISE_NOT_FOUND");
    // "Operational" is derived from agreements now — a franchise is renewable
    // only if it has an in-force (Valid) franchise agreement to renew from.
    const latest =
      await this.agreementRepo.findLatestSignedAgreementForFranchise(
        franchiseId,
      );
    if (!latest) {
      throw new ErrorException(
        "INVALID_STATE",
        "No active franchise agreement to renew from",
      );
    }
    const prev = latest.toProps();
    if (prev.programId == null) {
      throw new ErrorException(
        "INVALID_STATE",
        "Signed agreement is missing programId",
      );
    }
    const tenure =
      tenureOverride && tenureOverride > 0
        ? tenureOverride
        : (prev.tenure ?? 12);
    const entity = AgreementEntity.create({
      type: AgreementType.RENEWAL,
      franchiseId,
      franchiseeId: f.franchiseeId,
      programId: prev.programId,
      title: `Franchise renewal ${franchiseId}`,
      notes: null,
      metadata: null,
      tenure,
      expiresAt: null,
      franchiseFee: prev.franchiseFee,
      monthlyFee: prev.monthlyFee,
      materialCost: prev.materialCost,
      kitCost: prev.kitCost,
      royalty: prev.royalty,
      ciShare: prev.ciShare,
      franchiseShare: prev.franchiseShare,
      gstFranchiseFee: prev.gstFranchiseFee,
      gstRoyalty: prev.gstRoyalty,
      gstMaterialCost: prev.gstMaterialCost,
      installment: prev.installment,
      createdBy: adminId,
    });
    const saved = await this.agreementRepo.createWithProgram(entity);
    const sent = await this.sendForSignature(saved.toProps().id, adminId);
    return sent;
  }

  /**
   * Issue a program-scoped renewal for an Expired agreement. Creates a RENEWAL
   * agreement directly in `Approved` (terms supplied by admin — the renewal fee
   * may differ from the original), links it to the expired one via metadata,
   * and emits AgreementIssued so receivables/notifications trigger. The
   * franchisee then signs + pays it through the standard flow.
   */
  async createProgramRenewalAgreement(
    expiredAgreementId: number,
    adminId: number,
    dto: RenewProgramAgreementDto,
    adminScope?: AdminJwtPayload,
  ): Promise<AgreementProps> {
    const expired = await this.agreementRepo.findEntityById(expiredAgreementId);
    if (!expired) throw new AgreementNotFoundError();
    const prev = expired.toProps();
    await this.assertAdminCanAccessFranchise(prev.franchiseId, adminScope);
    if (prev.status !== AgreementStatus.Expired) {
      throw new ErrorException(
        "INVALID_STATE",
        "Only expired agreements can be renewed",
      );
    }
    if (prev.programId == null) {
      throw new ErrorException(
        "INVALID_STATE",
        "Expired agreement is missing programId",
      );
    }
    const existingRenewalId =
      await this.agreementRepo.findActiveRenewalIdForProgram(
        prev.franchiseId,
        prev.programId,
      );
    if (existingRenewalId != null) {
      throw new ErrorException(
        "INVALID_STATE",
        "An active renewal already exists for this program",
      );
    }
    const tenure = dto.tenure;
    const contentTemplateId = await this.lockedTemplateIdFor(
      prev.programId,
      AgreementType.RENEWAL,
    );
    const entity = AgreementEntity.createApproved({
      type: AgreementType.RENEWAL,
      contentTemplateId,
      franchiseId: prev.franchiseId,
      franchiseeId: prev.franchiseeId,
      programId: prev.programId,
      title: `Program renewal — ${prev.title ?? `#${prev.programId}`}`,
      metadata: { renewalOfAgreementId: expiredAgreementId },
      tenure,
      expiresAt: null,
      franchiseFee: dto.franchiseFee,
      monthlyFee: dto.monthlyFee,
      materialCost: dto.materialCost,
      kitCost: dto.kitCost,
      royalty: dto.royalty,
      ciShare: dto.ciShare,
      franchiseShare: dto.franchiseShare,
      gstFranchiseFee: dto.gstFranchiseFee,
      gstRoyalty: dto.gstRoyalty,
      gstMaterialCost: dto.gstMaterialCost,
      installment: dto.installment,
      createdBy: adminId,
    });
    const saved = await this.agreementRepo.createWithProgram(entity);
    const props = saved.toProps();
    await this.agreementsEmitter.emitAgreementIssued(
      new AgreementIssuedEvent(props.id, props.franchiseId, props.franchiseeId),
    );
    return this.toPlain(props);
  }

  /**
   * Post-refactor, `Expired` no longer exists as a status — expiration
   * collapses into `Void`. This method now voids the agreement with reason
   * "expired" recorded in metadata for audit. Kept under the same name
   * so existing schedulers / listeners that call it don't need to change.
   */
  async expireAgreement(agreementId: number, adminId: number) {
    const entity = await this.agreementRepo.findEntityById(agreementId);
    if (!entity) throw new AgreementNotFoundError();
    const next = entity.voidAgreement(adminId, "expired");
    const saved = await this.agreementRepo.save(next);
    return this.toPlain(saved.toProps());
  }

  /** Admin suspends a Valid agreement. */
  async suspendAgreement(
    agreementId: number,
    adminId: number,
    reason?: string | null,
    adminScope?: AdminJwtPayload,
  ) {
    const entity = await this.agreementRepo.findEntityById(agreementId);
    if (!entity) throw new AgreementNotFoundError();
    await this.assertAdminCanAccessFranchise(
      entity.toProps().franchiseId,
      adminScope,
    );
    const next = entity.suspend(adminId, reason ?? null);
    const saved = await this.agreementRepo.save(next);
    return this.toPlain(saved.toProps());
  }

  /** Admin reactivates a Suspended agreement back to Valid. */
  async reactivateAgreement(
    agreementId: number,
    adminId: number,
    adminScope?: AdminJwtPayload,
  ) {
    const entity = await this.agreementRepo.findEntityById(agreementId);
    if (!entity) throw new AgreementNotFoundError();
    await this.assertAdminCanAccessFranchise(
      entity.toProps().franchiseId,
      adminScope,
    );
    const next = entity.reactivate(adminId);
    const saved = await this.agreementRepo.save(next);
    return this.toPlain(saved.toProps());
  }

  /** Admin voids an agreement (permanent). */
  async voidAgreement(
    agreementId: number,
    adminId: number,
    reason?: string | null,
    adminScope?: AdminJwtPayload,
  ) {
    const entity = await this.agreementRepo.findEntityById(agreementId);
    if (!entity) throw new AgreementNotFoundError();
    await this.assertAdminCanAccessFranchise(
      entity.toProps().franchiseId,
      adminScope,
    );
    const next = entity.voidAgreement(adminId, reason ?? null);
    const saved = await this.agreementRepo.save(next);
    return this.toPlain(saved.toProps());
  }

  /**
   * Franchisee signs an Approved agreement.
   *
   * Behavior:
   *   - If `input.useExisting === true`, the agreement is signed using the
   *     signature already on file at `franchisee.franchiseeSignature` — no
   *     upload required. The franchisee must have a non-null signature on
   *     their profile.
   *   - Otherwise, the uploaded signature is persisted to the franchisee
   *     record (becoming their on-file signature for future agreements) and
   *     this agreement is signed in the same step.
   *
   * In both cases the agreement transitions from `signed=false` to
   * `signed=true` while remaining in `Approved`. Status only flips to
   * `Valid` once payment is linked (`linkPaymentOnVerifiedFeePayment`).
   *
   * If a verified fee payment for this agreement is already on file when
   * signing happens (rare but possible due to webhook ordering), the
   * payment is linked here in the same transaction and the agreement goes
   * straight to `Valid`.
   */
  async submitSignature(input: SubmitAgreementSignatureInput) {
    const entity = await this.agreementRepo.findEntityById(input.agreementId);
    if (!entity) throw new AgreementNotFoundError();
    const props = entity.toProps();

    if (props.status !== AgreementStatus.Approved) {
      throw new ErrorException(
        "INVALID_STATE",
        "Agreement cannot be signed in its current status",
      );
    }
    if (props.signed) {
      throw new ErrorException("INVALID_STATE", "Agreement is already signed");
    }

    // Use-existing vs upload path:
    //   - useExisting=true: caller asserts an on-file signature; we resolve
    //     it (throws if none) without writing.
    //   - upload path: persist the new signature to the franchisee record.
    const useExisting = input.useExisting === true;
    const signaturePath = useExisting
      ? await this.franchiseeSignature.resolveOrCaptureSignature(
          input.franchiseeId,
          undefined,
        )
      : await this.franchiseeSignature.resolveOrCaptureSignature(
          input.franchiseeId,
          input.uploadedPath,
        );

    let nextEntity = useExisting
      ? entity.useExistingSignature(input.franchiseeId, input.franchiseeId)
      : entity.uploadAndSign(input.franchiseeId, input.franchiseeId);

    // If payment already landed (webhook came in before signing), link it now
    // and let the entity transition Approved → Valid in the same transaction.
    const pendingSince = props.pendingSince ?? new Date(0);
    const paymentId = await this.resolveFeePaymentForAgreementSign(
      props.franchiseId,
      input.agreementId,
      pendingSince,
    );
    if (paymentId != null) {
      nextEntity = nextEntity.linkPayment(paymentId);
    }

    const p = await this.transactions.run(async (t) => {
      const saved = await this.agreementRepo.save(nextEntity, {
        transaction: t,
      });
      const propsAfterSave = saved.toProps();
      if (propsAfterSave.programId == null) {
        throw new ErrorException(
          "INVALID_STATE",
          "Agreement missing programId after sign",
        );
      }
      await this.signatureAudit.record(
        {
          agreementKind: "franchisee_agreement",
          agreementId: propsAfterSave.id,
          signerKind: "franchisee",
          signerId: input.franchiseeId,
          signaturePath,
          signatureMethod: useExisting ? null : (input.signatureMethod ?? null),
          consentVersion: input.consentVersion ?? null,
          ipAddress: input.ipAddress ?? null,
          userAgent: input.userAgent ?? null,
          documentSnapshotBefore: JSON.stringify({
            id: propsAfterSave.id,
            type: propsAfterSave.type,
            franchiseId: propsAfterSave.franchiseId,
            programId: propsAfterSave.programId,
            tenure: propsAfterSave.tenure,
            franchiseFee: propsAfterSave.franchiseFee,
            monthlyFee: propsAfterSave.monthlyFee,
          }),
        },
        { transaction: t },
      );
      await this.agreementsEmitter.emitAgreementSigned(
        new AgreementSignedEvent(
          propsAfterSave.id,
          propsAfterSave.franchiseId,
          propsAfterSave.franchiseeId,
          propsAfterSave.type,
          propsAfterSave.programId,
          propsAfterSave.paymentId,
          propsAfterSave.expiresAt,
          propsAfterSave.tenure,
        ),
        t,
      );
      return propsAfterSave;
    });
    return this.toPlain(p);
  }

  /** Resolve the agreement's legal document for a franchisee (ownership-scoped read). */
  async getResolvedAgreementContentForFranchisee(
    agreementId: number,
    franchiseeId: number,
  ): Promise<AgreementContent | null> {
    const props = await this.getAgreementForFranchisee(
      agreementId,
      franchiseeId,
    );
    return this.resolveAgreementContent(props);
  }

  /** Resolve the agreement's legal document for an admin. */
  async getResolvedAgreementContentForAdmin(
    agreementId: number,
    admin?: AdminJwtPayload,
  ): Promise<AgreementContent | null> {
    const props = await this.getAgreementForAdmin(agreementId, admin);
    return this.resolveAgreementContent(props);
  }
}
