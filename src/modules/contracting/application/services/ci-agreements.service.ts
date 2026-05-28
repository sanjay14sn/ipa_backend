import { Injectable, Inject, forwardRef, Logger } from '@nestjs/common';
import { CIAgreementRepository, CIAgreementView } from '../../infrastructure/repositories/ci-agreement.repository';
import { AgreementRepository } from '../../infrastructure/repositories/agreement.repository';
import { AgreementsEventEmitter } from '../../events/agreements.emitter';
import { AgreementNotFoundError } from '../../contracting.errors';
import { ErrorException } from '@shared/errors/error-exception';
import { assertSignaturePath } from '../../domain/validators/agreement.validator';
import { FranchiseeSignatureService } from '../../../partner-identity/application/services/franchisee-signature.service';
import { CISignatureService } from '@course-instructor/application/services/ci-signature.service';
import { ListQueryDto } from '@shared/pagination/pagination.dto';
import { CIAgreementPhase } from '../../domain/entities/ci-agreement.entity';
import { CITrainingService } from '@ci-training/application/services/ci-training.service';
import { CIAgreementFullySignedEvent } from '@shared/events/domain-events.classes';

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
  validFrom: string | null;
  validUntil: string | null;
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
}

function toDetailView(
  view: CIAgreementView,
  receivables: CIAgreementReceivableView[],
): CIAgreementDetailView {
  return {
    id: view.id,
    title: view.title,
    phase: (() => {
      switch (view.status) {
        case 'PendingCISignature': return 'PENDING_CI_SIGNATURE';
        case 'PendingFranchiseeSignature': return 'PENDING_FRANCHISEE_SIGNATURE';
        case 'Signed': return 'SIGNED';
        case 'Expired': return 'EXPIRED';
        default: return 'PENDING_CI_SIGNATURE';
      }
    })() as CIAgreementPhase,
    validFrom: view.validFrom,
    validUntil: view.validUntil,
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
  };
}

@Injectable()
export class CIAgreementsService {
  private readonly logger = new Logger(CIAgreementsService.name);

  constructor(
    private readonly ciAgreements: CIAgreementRepository,
    private readonly agreements: AgreementRepository,
    private readonly agreementsEmitter: AgreementsEventEmitter,
    private readonly franchiseeSignature: FranchiseeSignatureService,
    private readonly ciSignature: CISignatureService,
    @Inject(forwardRef(() => CITrainingService))
    private readonly ciTraining: CITrainingService,
  ) {}

  /**
   * Called by IssueCiAgreementListener when a CI is approved.
   * Copies ciShare from the latest signed franchise agreement for that franchise.
   */
  async issueCiAgreement(input: {
    instructorId: number;
    instructorCode: string;
    franchiseId: string;
    franchiseeId: number;
    programId: number;
    validFrom: string;
    validUntil: string;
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
      validFrom: input.validFrom,
      validUntil: input.validUntil,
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
    // 1. Resolve/capture signature onto course_instructor (mirrors signAsFranchisee using franchiseeSignature)
    await this.ciSignature.resolveOrCaptureSignature(
      input.instructorId,
      input.useExisting ? undefined : input.uploadedPath,
    );

    // 2. Load the entity and mark it signed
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
    // Verify ownership
    const entity = await this.ciAgreements.findEntityByIdForInstructor(
      agreementId,
      instructorId,
    );
    if (!entity) throw new AgreementNotFoundError();
    // Write signature to course_instructor (not the agreement)
    // Overwrites on-file signature even if agreement is already signed — same behaviour as franchisee replaceSignature.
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
   * Creates a fully-signed CI agreement for an existing CI being back-filled
   * via the admin "Setup Existing CI" wizard. Validates date inputs, derives
   * ciShare from the franchise's latest signed program agreement, and inserts
   * the row in `Signed` status with the historical signing date.
   */
  async createBackSignedForExistingCI(input: {
    instructorId: number;
    instructorCode: string;
    franchiseId: string;
    franchiseeId: number;
    programId: number;
    validFrom: string;
    validUntil: string;
    signedAt: string;
    title?: string;
  }) {
    if (input.validUntil <= input.validFrom) {
      throw new ErrorException(
        'BAD_REQUEST',
        'validUntil must be after validFrom',
      );
    }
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

    return this.ciAgreements.createBackSignedCiAgreement({
      franchiseId: input.franchiseId,
      franchiseeId: input.franchiseeId,
      courseInstructorId: input.instructorId,
      programId: input.programId,
      title:
        input.title ?? `Course Instructor Agreement ${input.instructorCode}`,
      validFrom: input.validFrom,
      validUntil: input.validUntil,
      ciShare,
      signedAt: new Date(input.signedAt),
    });
  }
}
