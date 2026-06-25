import { Injectable, Inject, forwardRef, Logger } from '@nestjs/common';
import { CIAgreementRepository, CIAgreementView } from '../../infrastructure/repositories/ci-agreement.repository';
import { AgreementRepository } from '../../infrastructure/repositories/agreement.repository';
import { FranchiseRepository } from '../../../franchise-network/infrastructure/repositories/franchise.repository';
import { AgreementsEventEmitter } from '../../events/agreements.emitter';
import { AgreementNotFoundError } from '../../contracting.errors';
import { ErrorException } from '@shared/errors/error-exception';
import { assertSignaturePath } from '../../domain/validators/agreement.validator';
import { FranchiseeSignatureService } from '../../../partner-identity/application/services/franchisee-signature.service';
import { CISignatureService } from '@course-instructor/application/services/ci-signature.service';
import { ListQueryDto } from '@shared/pagination/pagination.dto';
import { CIAgreementEntity, CIAgreementPhase } from '../../domain/entities/ci-agreement.entity';
import { CITrainingService } from '@ci-training/application/services/ci-training.service';
import { CIAgreementFullySignedEvent } from '@shared/events/domain-events.classes';
import type { AdminJwtPayload } from '@infra/auth/auth.types';

type CIAgreementReceivableView = {
  id: number;
  receivableOrder: number;
  label: string;
  levelFrom: number;
  levelTo: number;
  trainingLevelIds: { id: number; name: string; code: string; displayOrder: number }[];
  fee: number;
  status: 'pending' | 'paid' | 'waived';
};

export interface CIAgreementDetailView {
  id: number;
  title: string;
  phase: CIAgreementPhase;
  tenure: number | null;
  expiresAt: Date | null;
  dateOfSigning: Date | null;
  ciSignedAt: Date | null;
  franchiseeSignedAt: Date | null;
  ciShare: number | null;
  franchisee: { name: string; centreName: string; centreAddress: string } | null;
  instructor: { name: string; address: string | null; phone: string | null } | null;
  levelDurations: { l1: number; l2: number };
  receivables: CIAgreementReceivableView[];
  ciSignatureUrl: string | null;
  franchiseeSignatureUrl: string | null;
  status: string;
  ciSigned: boolean;
  franchiseeSigned: boolean;
  metadata: Record<string, unknown> | null;
}

function toDetailView(
  view: CIAgreementView,
  receivables: CIAgreementReceivableView[],
): CIAgreementDetailView {
  const entity = CIAgreementEntity.reconstitute(view);
  return {
    id: view.id,
    title: view.title,
    phase: entity.phase,
    tenure: view.tenure,
    expiresAt: view.expiresAt,
    dateOfSigning: view.dateOfSigning,
    ciSignedAt: view.ciSignedAt,
    franchiseeSignedAt: view.franchiseeSignedAt,
    ciShare: view.ciShare,
    franchisee: {
      name: view.franchiseeName,
      centreName: view.centreName,
      centreAddress: view.centreAddress,
    },
    instructor: {
      name: view.instructorName,
      address: view.instructorAddress,
      phone: view.instructorPhone,
    },
    levelDurations: view.levelDurations,
    receivables,
    ciSignatureUrl: view.ciSignature ?? null,
    franchiseeSignatureUrl: view.franchiseeSignature ?? null,
    status: view.status,
    ciSigned: view.ciSigned,
    franchiseeSigned: view.franchiseeSigned,
    metadata: view.metadata,
  };
}

@Injectable()
export class CIAgreementsService {
  private readonly logger = new Logger(CIAgreementsService.name);

  constructor(
    private readonly ciAgreements: CIAgreementRepository,
    private readonly agreements: AgreementRepository,
    private readonly franchiseRepo: FranchiseRepository,
    private readonly agreementsEmitter: AgreementsEventEmitter,
    private readonly franchiseeSignature: FranchiseeSignatureService,
    private readonly ciSignature: CISignatureService,
    @Inject(forwardRef(() => CITrainingService))
    private readonly ciTraining: CITrainingService,
  ) {}

  /**
   * Called by IssueCiAgreementListener when a CI is approved.
   * Creates the agreement in Approved status (unsigned). expiresAt is null
   * until both parties sign; it is derived in the entity's franchiseeSign()
   * and persisted via saveEntity().
   */
  async issueCiAgreement(input: {
    instructorId: number;
    instructorCode: string;
    franchiseId: string;
    franchiseeId: number;
    programId: number;
    tenure: number;
    title?: string;
  }) {
    const existing = await this.ciAgreements.findLatestByInstructor(input.instructorId);
    if (existing) return existing;

    const franchiseAgreement = await this.agreements.findLatestSignedForFranchiseProgram(
      input.franchiseId,
      input.programId,
    );
    const ciShare = franchiseAgreement?.ciShare ?? null;

    return this.ciAgreements.createCiAgreement({
      franchiseId: input.franchiseId,
      franchiseeId: input.franchiseeId,
      courseInstructorId: input.instructorId,
      programId: input.programId,
      title: input.title ?? `Course Instructor Agreement ${input.instructorCode}`,
      tenure: input.tenure,
      ciShare,
    });
  }

  async getForFranchisee(agreementId: number, franchiseeId: number): Promise<CIAgreementDetailView | null> {
    const view = await this.ciAgreements.findViewByIdForFranchisee(agreementId, franchiseeId);
    if (!view) return null;
    const receivables = (await this.ciTraining.getReceivablesForCI(
      view.courseInstructorId,
    )) as CIAgreementReceivableView[];
    return toDetailView(view, receivables);
  }

  async getForInstructor(instructorId: number): Promise<CIAgreementDetailView | null> {
    const view = await this.ciAgreements.findViewForInstructor(instructorId);
    if (!view) return null;

    const receivables = (await this.ciTraining.getReceivablesForCI(
      instructorId,
    )) as CIAgreementReceivableView[];

    return toDetailView(view, receivables);
  }

  async signAsInstructor(input: {
    agreementId: number;
    instructorId: number;
    useExisting?: boolean;
    uploadedPath?: string;
  }) {
    await this.ciSignature.resolveOrCaptureSignature(
      input.instructorId,
      input.useExisting ? undefined : input.uploadedPath,
    );

    const entity = await this.ciAgreements.findEntityByIdForInstructor(
      input.agreementId,
      input.instructorId,
    );
    if (!entity) throw new AgreementNotFoundError();
    const signed = entity.ciSign(input.instructorId);
    return this.ciAgreements.saveEntity(signed);
  }

  async signAsFranchisee(input: {
    agreementId: number;
    franchiseeId: number;
    uploadedPath?: string;
  }) {
    await this.franchiseeSignature.resolveOrCaptureSignature(
      input.franchiseeId,
      input.uploadedPath,
    );

    const entity = await this.ciAgreements.findEntityByIdForFranchisee(
      input.agreementId,
      input.franchiseeId,
    );
    if (!entity) throw new AgreementNotFoundError();

    // franchiseeSign derives expiresAt = now + tenure and transitions → Valid.
    const signed = entity.franchiseeSign(input.franchiseeId);
    const saved = await this.ciAgreements.saveEntity(signed);
    this.agreementsEmitter
      .emitCiAgreementFullySigned(
        new CIAgreementFullySignedEvent(
          saved.id,
          saved.courseInstructorId,
          input.franchiseeId,
        ),
      )
      .catch((err: unknown) => {
        this.logger.error(
          'CI_AGREEMENT_FULLY_SIGNED listener failed (instructor may not be Active yet)',
          err instanceof Error ? err.stack : err,
        );
      });
    return saved;
  }

  async patchCISignature(
    agreementId: number,
    instructorId: number,
    signaturePath: string,
  ): Promise<void> {
    assertSignaturePath(signaturePath);
    const entity = await this.ciAgreements.findEntityByIdForInstructor(
      agreementId,
      instructorId,
    );
    if (!entity) throw new AgreementNotFoundError();
    await this.ciSignature.replaceSignature(instructorId, signaturePath);
  }

  async listForFranchisee(franchiseeId: number, query: ListQueryDto = {}) {
    return this.ciAgreements.listForFranchisee(franchiseeId, query);
  }

  async adminSetCiShare(agreementId: number, ciShare: number) {
    const [affected] = await this.ciAgreements.update(
      { id: agreementId } as any,
      { ciShare } as any,
    );
    if (affected === 0) throw new AgreementNotFoundError();
    return { ok: true };
  }

  /**
   * Back-fills a CI agreement for an existing CI (admin "Setup Existing CI" wizard).
   * Mirrors the franchise back-fill pattern: create Approved → sign both parties
   * with historical date through the entity → entity derives expiresAt → saveEntity persists.
   */
  async createBackSignedForExistingCI(input: {
    instructorId: number;
    instructorCode: string;
    franchiseId: string;
    franchiseeId: number;
    programId: number;
    tenure: number;
    signedAt: string;
    title?: string;
  }) {
    const today = new Date().toISOString().slice(0, 10);
    if (input.signedAt > today) {
      throw new ErrorException(
        'BAD_REQUEST',
        'agreementSignedAt cannot be in the future',
      );
    }

    const franchiseAgreement = await this.agreements.findLatestSignedForFranchiseProgram(
      input.franchiseId,
      input.programId,
    );
    if (!franchiseAgreement) {
      throw new ErrorException(
        'BAD_REQUEST',
        `Franchise ${input.franchiseId} has no valid agreement for program ${input.programId}`,
      );
    }
    const ciShare = franchiseAgreement.ciShare ?? null;

    // 1. Create unsigned Approved agreement with tenure (expiresAt null until signed).
    const created = await this.ciAgreements.createCiAgreement({
      franchiseId: input.franchiseId,
      franchiseeId: input.franchiseeId,
      courseInstructorId: input.instructorId,
      programId: input.programId,
      title: input.title ?? `Course Instructor Agreement ${input.instructorCode}`,
      tenure: input.tenure,
      ciShare,
    });

    // 2. Sign both parties with the historical date via entity transitions.
    //    franchiseeSign() derives expiresAt = historicalDate + tenure.
    const historicalDate = new Date(input.signedAt);
    const afterCiSign = CIAgreementEntity.reconstitute(created).ciSign(
      input.instructorId,
      historicalDate,
    );
    const afterFranchiseeSign = afterCiSign.franchiseeSign(
      input.franchiseeId,
      historicalDate,
    );

    // 3. Persist — saveEntity writes expiresAt, status Valid, signing timestamps.
    return this.ciAgreements.saveEntity(afterFranchiseeSign);
  }

  // ─── Admin read methods ───────────────────────────────────────────────────

  async listForAdmin(query: ListQueryDto = {}, admin?: AdminJwtPayload) {
    const franchiseIds = await this.resolveAdminFranchiseScope(admin);
    return this.ciAgreements.listForAdmin(query, franchiseIds);
  }

  async getForAdmin(agreementId: number): Promise<CIAgreementDetailView | null> {
    const view = await this.ciAgreements.findViewById(agreementId);
    if (!view) return null;
    const receivables = (await this.ciTraining.getReceivablesForCI(
      view.courseInstructorId,
    )) as CIAgreementReceivableView[];
    return toDetailView(view, receivables);
  }

  // ─── Admin lifecycle actions ─────────────────────────────────────────────

  async suspendCiAgreement(
    agreementId: number,
    reason?: string | null,
    admin?: AdminJwtPayload,
  ) {
    const entity = await this.ciAgreements.findEntityById(agreementId);
    if (!entity) throw new AgreementNotFoundError();
    await this.assertAdminCanAccessFranchise(entity.toProps().franchiseId, admin);
    const next = entity.suspend(reason ?? null);
    return this.ciAgreements.saveEntity(next);
  }

  async reactivateCiAgreement(
    agreementId: number,
    admin?: AdminJwtPayload,
  ) {
    const entity = await this.ciAgreements.findEntityById(agreementId);
    if (!entity) throw new AgreementNotFoundError();
    await this.assertAdminCanAccessFranchise(entity.toProps().franchiseId, admin);
    const next = entity.reactivate();
    return this.ciAgreements.saveEntity(next);
  }

  async voidCiAgreement(
    agreementId: number,
    reason?: string | null,
    admin?: AdminJwtPayload,
  ) {
    const entity = await this.ciAgreements.findEntityById(agreementId);
    if (!entity) throw new AgreementNotFoundError();
    await this.assertAdminCanAccessFranchise(entity.toProps().franchiseId, admin);
    const next = entity.voidAgreement(reason ?? null);
    return this.ciAgreements.saveEntity(next);
  }

  /**
   * Renews (extends) an Expired CI agreement in place — no re-signing.
   * Sets a new tenure and derives a fresh expiresAt = effectiveDate + tenure,
   * transitioning the agreement back to Valid. Tracked via metadata.renewals.
   */
  async renewCiAgreement(
    agreementId: number,
    input: { tenure: number; effectiveDate: string },
    admin?: AdminJwtPayload,
  ) {
    const entity = await this.ciAgreements.findEntityById(agreementId);
    if (!entity) throw new AgreementNotFoundError();
    await this.assertAdminCanAccessFranchise(entity.toProps().franchiseId, admin);
    const next = entity.renew({
      tenure: input.tenure,
      effectiveDate: new Date(input.effectiveDate),
      by: admin?.sub ?? null,
    });
    return this.ciAgreements.saveEntity(next);
  }

  // ─── Private helpers ─────────────────────────────────────────────────────

  private isSuperAdmin(admin?: AdminJwtPayload): boolean {
    return admin?.adminRole === 'super';
  }

  private async resolveAdminFranchiseScope(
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
}
