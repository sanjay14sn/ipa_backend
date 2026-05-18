import { Injectable, Inject, forwardRef, Logger } from '@nestjs/common';
import { CIAgreementRepository, CIAgreementView } from '../../infrastructure/repositories/ci-agreement.repository';
import { AgreementRepository } from '../../infrastructure/repositories/agreement.repository';
import { AgreementsEventEmitter } from '../../events/agreements.emitter';
import { AgreementNotFoundError } from '../../contracting.errors';
import { assertSignaturePath } from '../../domain/validators/agreement.validator';
import { ListQueryDto } from '@shared/pagination/pagination.dto';
import { CIAgreementPhase } from '../../domain/entities/ci-agreement.entity';
import { CITrainingService } from '@ci-training/application/services/ci-training.service';
import { CIAgreementFullySignedEvent } from '@shared/events/domain-events.classes';

type CIAgreementTrainingPackageView = {
  id: number;
  programId: number;
  name: string;
  code: string;
  description?: string | null;
  packageOrder: number;
  trainingLevelIds: number[];
  fee: number;
  currency?: string;
  isActive: boolean;
  purchaseStatus: 'UNPAID' | 'PENDING' | 'PAID';
  isPurchased: boolean;
};

export interface CIAgreementDetailView {
  id: number;
  title: string;
  phase: CIAgreementPhase;
  validFrom: string | null;
  validUntil: string | null;
  dateOfSigning: Date | null;
  ciShare: number | null;
  franchisee: { name: string; centreName: string; centreAddress: string } | null;
  instructor: { name: string; address: string | null; phone: string | null } | null;
  levelDurations: { l1: number; l2: number };
  trainingPackages: CIAgreementTrainingPackageView[];
}

function toDetailView(
  view: CIAgreementView,
  trainingPackages: CIAgreementTrainingPackageView[],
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
    trainingPackages,
  };
}

@Injectable()
export class CIAgreementsService {
  private readonly logger = new Logger(CIAgreementsService.name);

  constructor(
    private readonly ciAgreements: CIAgreementRepository,
    private readonly agreements: AgreementRepository,
    private readonly agreementsEmitter: AgreementsEventEmitter,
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
    const trainingPackages = (await this.ciTraining.listTrainingPackagesForInstructor(
      view.courseInstructorId,
    )) as CIAgreementTrainingPackageView[];
    return toDetailView(view, trainingPackages);
  }

  async getForInstructor(instructorId: number): Promise<CIAgreementDetailView | null> {
    const view = await this.ciAgreements.findViewForInstructor(instructorId);
    if (!view) return null;

    const trainingPackages = (await this.ciTraining.listTrainingPackagesForInstructor(
      instructorId,
    )) as CIAgreementTrainingPackageView[];

    return toDetailView(view, trainingPackages);
  }

  async signAsInstructor(input: {
    agreementId: number;
    instructorId: number;
    signaturePath: string;
  }) {
    assertSignaturePath(input.signaturePath);
    const entity = await this.ciAgreements.findEntityByIdForInstructor(
      input.agreementId,
      input.instructorId,
    );
    if (!entity) throw new AgreementNotFoundError();
    const signed = entity.ciSign(input.signaturePath, input.instructorId);
    return this.ciAgreements.saveEntity(signed);
  }

  async signAsFranchisee(input: {
    agreementId: number;
    franchiseeId: number;
    signaturePath?: string;
  }) {
    const entity = await this.ciAgreements.findEntityByIdForFranchisee(
      input.agreementId,
      input.franchiseeId,
    );
    if (!entity) throw new AgreementNotFoundError();

    let signaturePath = input.signaturePath?.trim() || null;
    if (!signaturePath) {
      const franchiseAgreement = await this.agreements.findLatestSignedAgreementForFranchise(
        entity.toProps().franchiseId,
      );
      signaturePath = franchiseAgreement?.toProps().franchiseeSignature ?? null;
    }
    assertSignaturePath(signaturePath ?? '');

    const signed = entity.franchiseeSign(signaturePath!, input.franchiseeId);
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
}
