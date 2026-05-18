import { Injectable } from '@nestjs/common';
import { addMonths } from 'date-fns';
import { Transaction } from '@sequelize/core';
import { AgreementRepository } from '../../infrastructure/repositories/agreement.repository';
import {
  AgreementEntity,
  AgreementProps,
} from '../../domain/entities/agreement.entity';
import {
  AgreementStatus,
  AgreementType,
  FranchiseStatus,
  PaymentRecordStatus,
  PaymentType,
} from '@shared/enums/domain.enums';
import { FranchiseRepository } from '../../../franchise-network/infrastructure/repositories/franchise.repository';
import { FranchiseePaymentRepository } from '../../../billing/infrastructure/repositories/franchisee-payment.repository';
import { ErrorException } from '@shared/errors/error-exception';
import { AdminJwtPayload } from '@infra/auth/auth.types';
import { AgreementNotFoundError } from '../../contracting.errors';
import {
  AgreementIssuedEvent,
  AgreementSignedEvent,
  CIAgreementIssuedEvent,
} from '@shared/events/domain-events.classes';
import { AgreementsEventEmitter } from '../../events/agreements.emitter';
import { assertSignaturePath } from '../../domain/validators/agreement.validator';
import { ListQueryDto } from '@shared/pagination/pagination.dto';
import {
  AdminSetDraftAgreementTermsInput,
  BulkCreateDraftAgreementsRow,
  CreateDraftAgreementApplicationInput,
  CreateDraftAgreementInput,
  CreateOrUpdateDraftWithTermsInput,
  LinkPaymentOnVerifiedFeePaymentInput,
  SubmitAgreementSignatureInput,
} from '../dto/agreements-service.inputs';

@Injectable()
export class AgreementsService {
  constructor(
    private readonly agreementRepo: AgreementRepository,
    private readonly franchiseRepo: FranchiseRepository,
    private readonly franchiseePaymentRepo: FranchiseePaymentRepository,
    private readonly agreementsEmitter: AgreementsEventEmitter,
  ) {}

  private isSuperAdmin(admin?: AdminJwtPayload): boolean {
    return admin?.adminRole === 'super';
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
      throw new ErrorException('FORBIDDEN');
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

    for (const row of rows) {
      const d = row.acquirerData as { agreementId?: number } | null;
      if (d?.agreementId === agreementId) return row.id;
    }

    const sinceMs = pendingSince.getTime();
    for (const row of rows) {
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
    const expiresAt = addMonths(new Date(), tenure);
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
          expiresAt,
          totalAmount: input.totalAmount,
        },
        input.adminId,
      );
      const saved = await this.agreementRepo.save(merged);
      return this.toPlain(saved.toProps());
    }

    const entity = AgreementEntity.create({
      type: AgreementType.NEW_FRANCHISE,
      franchiseId: input.franchiseId,
      franchiseeId: input.franchiseeId,
      programId: input.programId,
      title: `Franchise agreement ${input.franchiseId}`,
      notes: null,
      metadata: null,
      tenure,
      expiresAt,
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
      totalAmount: input.totalAmount,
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
        'INVALID_STATE',
        'Terms can only be set on draft agreements',
      );
    }
    const programId = p.programId ?? dto.programId;
    const totalAmount = dto.totalAmount ?? Number(dto.franchiseFee);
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
      totalAmount,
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
    if (p.totalAmount == null || Number(p.totalAmount) <= 0) return null;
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

  async sendForSignature(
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
    const next = entity.sendForSignature(adminId);
    const saved = await this.agreementRepo.save(next);
    const props = saved.toProps();
    await this.agreementsEmitter.emitAgreementIssued(
      new AgreementIssuedEvent(props.id, props.franchiseId, props.franchiseeId),
    );
    return this.toPlain(props);
  }

  async listForFranchisee(franchiseeId: number, query: ListQueryDto = {}) {
    const franchiseId = query.franchiseId;
    const page = await this.agreementRepo.findPaginatedForFranchisee(
      franchiseeId,
      query,
      franchiseId != null && franchiseId !== '' ? franchiseId : undefined,
    );
    return {
      rows: page.rows.map((p) => this.toPlain(p)),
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
      rows: page.rows.map((p) => this.toPlain(p)),
      total: page.total,
      page: page.page,
      limit: page.limit,
    };
  }

  async getAgreementForAdmin(agreementId: number, admin?: AdminJwtPayload) {
    const entity = await this.agreementRepo.findEntityById(agreementId);
    if (!entity) throw new AgreementNotFoundError();
    await this.assertAdminCanAccessFranchise(entity.toProps().franchiseId, admin);
    return this.toPlain(entity.toProps());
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
    const year = asOf.getFullYear();
    const month = String(asOf.getMonth() + 1).padStart(2, '0');
    const date = String(asOf.getDate()).padStart(2, '0');
    const day = `${year}-${month}-${date}`;
    if (!agreement.validFrom || !agreement.validUntil) return false;
    return agreement.validFrom <= day && day <= agreement.validUntil;
  }

  async issueCiAgreementFromApproval(input: {
    instructorId: number;
    instructorCode: string;
    franchiseId: string;
    franchiseeId: number;
    programId: number;
    validFrom: string;
    validUntil: string;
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
      validFrom: input.validFrom,
      validUntil: input.validUntil,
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

  async signCiAgreementAsInstructor(input: {
    agreementId: number;
    instructorId: number;
    signaturePath: string;
  }) {
    assertSignaturePath(input.signaturePath);
    const entity = await this.agreementRepo.findCiAgreementByIdForInstructor(
      input.agreementId,
      input.instructorId,
    );
    if (!entity) throw new AgreementNotFoundError();
    const next = entity.ciSign(
      input.signaturePath,
      input.instructorId,
      input.instructorId,
    );
    const saved = await this.agreementRepo.save(next);
    return this.toPlain(saved.toProps());
  }

  async signCiAgreementAsFranchisee(input: {
    agreementId: number;
    franchiseeId: number;
    signaturePath: string;
  }) {
    assertSignaturePath(input.signaturePath);
    const entity = await this.agreementRepo.findCiAgreementByIdForFranchisee(
      input.agreementId,
      input.franchiseeId,
    );
    if (!entity) throw new AgreementNotFoundError();
    const p = entity.toProps();
    if (!p.ciSignedAt) {
      throw new ErrorException(
        'INVALID_STATE',
        'Course instructor must sign first',
      );
    }

    const next = entity.sign(
      input.signaturePath,
      input.franchiseeId,
      p.paymentId ?? null,
      input.franchiseeId,
    );
    const saved = await this.agreementRepo.save(next);
    const out = saved.toProps();
    if (out.programId == null) {
      throw new ErrorException('INVALID_STATE', 'Agreement missing programId');
    }
    await this.agreementsEmitter.emitAgreementSigned(
      new AgreementSignedEvent(
        out.id,
        out.franchiseId,
        out.franchiseeId,
        out.type,
        out.programId,
        out.paymentId,
        out.expiresAt,
        out.tenure,
      ),
    );
    return this.toPlain(out);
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
   * Pay-after-sign: link verified fee payment to a Signed agreement with no paymentId yet.
   * Mirrors the existing listener guards (no throw on mismatch â€” idempotent no-op).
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
    if (p.status !== AgreementStatus.Signed) return;
    if (p.paymentId != null) return;
    const next = entity.linkPayment(input.paymentId);
    await this.agreementRepo.save(next);
  }

  async getSignedAgreementsDescForFranchise(
    franchiseId: string,
  ): Promise<AgreementProps[]> {
    return this.agreementRepo.findSignedAgreementsForFranchiseDesc(franchiseId);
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
    if (!f) throw new ErrorException('FRANCHISE_NOT_FOUND');
    if (f.status !== FranchiseStatus.Active) {
      throw new ErrorException(
        'INVALID_STATE',
        'Renewal is only for active franchises',
      );
    }
    const latest =
      await this.agreementRepo.findLatestSignedAgreementForFranchise(
        franchiseId,
      );
    if (!latest) {
      throw new ErrorException(
        'INVALID_STATE',
        'No signed franchise agreement to renew from',
      );
    }
    const prev = latest.toProps();
    if (prev.programId == null) {
      throw new ErrorException(
        'INVALID_STATE',
        'Signed agreement is missing programId',
      );
    }
    const tenure =
      tenureOverride && tenureOverride > 0
        ? tenureOverride
        : (prev.tenure ?? 12);
    const expiresAt = addMonths(new Date(), tenure);
    const entity = AgreementEntity.create({
      type: AgreementType.RENEWAL,
      franchiseId,
      franchiseeId: f.franchiseeId,
      programId: prev.programId,
      title: `Franchise renewal ${franchiseId}`,
      notes: null,
      metadata: null,
      tenure,
      expiresAt,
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
      totalAmount: prev.totalAmount,
      createdBy: adminId,
    });
    const saved = await this.agreementRepo.createWithProgram(entity);
    const sent = await this.sendForSignature(saved.toProps().id, adminId);
    return sent;
  }

  async expireAgreement(agreementId: number, adminId: number) {
    const entity = await this.agreementRepo.findEntityById(agreementId);
    if (!entity) throw new AgreementNotFoundError();
    const next = entity.markExpired(adminId);
    const saved = await this.agreementRepo.save(next);
    return this.toPlain(saved.toProps());
  }

  async submitSignature(input: SubmitAgreementSignatureInput) {
    assertSignaturePath(input.signaturePath);
    const entity = await this.agreementRepo.findEntityById(input.agreementId);
    if (!entity) throw new AgreementNotFoundError();
    const status = entity.toProps().status;
    const props = entity.toProps();
    const franchiseId = props.franchiseId;

    let next;
    let emitSigned = false;
    if (status === AgreementStatus.PendingSignature) {
      const pendingSince = props.pendingSince ?? new Date(0);
      const paymentId = await this.resolveFeePaymentForAgreementSign(
        franchiseId,
        input.agreementId,
        pendingSince,
      );
      next = entity.sign(
        input.signaturePath,
        input.franchiseeId,
        paymentId,
        input.franchiseeId,
      );
      emitSigned = true;
    } else if (status === AgreementStatus.Signed) {
      next = entity.replaceSignature(
        input.signaturePath,
        input.franchiseeId,
        input.franchiseeId,
      );
    } else {
      throw new ErrorException(
        'INVALID_STATE',
        'Agreement cannot be signed in its current status',
      );
    }

    const saved = await this.agreementRepo.save(next);
    const p = saved.toProps();
    if (emitSigned) {
      if (p.programId == null) {
        throw new ErrorException(
          'INVALID_STATE',
          'Agreement missing programId after sign',
        );
      }
      await this.agreementsEmitter.emitAgreementSigned(
        new AgreementSignedEvent(
          p.id,
          p.franchiseId,
          p.franchiseeId,
          p.type,
          p.programId,
          p.paymentId,
          p.expiresAt,
          p.tenure,
        ),
      );
    }
    return this.toPlain(p);
  }
}
