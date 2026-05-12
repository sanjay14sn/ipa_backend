import { AgreementStatus, AgreementType } from '@shared/enums/domain.enums';
import {
  AgreementForbiddenError,
  AgreementInvalidTransitionError,
  AgreementPaymentAlreadyLinkedError,
  CannotVoidSignedAgreementError,
} from '../../contracting.errors';

export interface AgreementProps {
  id: number;
  type: AgreementType;
  status: AgreementStatus;
  franchiseId: string;
  franchiseeId: number;
  courseInstructorId: number | null;
  programId: number | null;
  title: string;
  notes: string | null;
  metadata: Record<string, unknown> | null;
  tenure: number | null;
  expiresAt: Date | null;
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
  totalAmount: number | null;
  validFrom: string | null;
  validUntil: string | null;
  ciSignature: string | null;
  ciSignedAt: Date | null;
  franchiseeSignature: string | null;
  franchiseeSignedAt: Date | null;
  dateOfSigning: Date | null;
  createdAt?: Date | null;
  paymentId: number | null;
  createdBy: number | null;
  updatedBy: number | null;
  /** Row `updatedAt` when loaded from DB â€” used for fee resolution after send-for-signature. */
  pendingSince?: Date | null;
}

export type AgreementTermsUpdateInput = {
  programId: number;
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
  tenure: number;
  expiresAt: Date | null;
  totalAmount: number;
};

export class AgreementEntity {
  private constructor(private readonly props: AgreementProps) {}

  static reconstitute(props: AgreementProps): AgreementEntity {
    return new AgreementEntity(props);
  }

  /**
   * New draft not yet persisted. Use `id: 0` until `createWithProgram` assigns a real id.
   */
  static create(input: {
    type: AgreementType;
    franchiseId: string;
    franchiseeId: number;
    programId: number;
    title: string;
    notes?: string | null;
    metadata?: Record<string, unknown> | null;
    tenure?: number | null;
    expiresAt?: Date | null;
    franchiseFee?: number | null;
    monthlyFee?: number | null;
    materialCost?: number | null;
    kitCost?: number | null;
    royalty?: number | null;
    ciShare?: number | null;
    franchiseShare?: number | null;
    gstFranchiseFee?: boolean | null;
    gstRoyalty?: boolean | null;
    gstMaterialCost?: boolean | null;
    installment?: boolean | null;
    totalAmount?: number | null;
    createdBy: number | null;
  }): AgreementEntity {
    return new AgreementEntity({
      id: 0,
      type: input.type,
      status: AgreementStatus.Draft,
      franchiseId: input.franchiseId,
      franchiseeId: input.franchiseeId,
      courseInstructorId: null,
      programId: input.programId,
      title: input.title,
      notes: input.notes ?? null,
      metadata: input.metadata ?? null,
      tenure: input.tenure ?? null,
      expiresAt: input.expiresAt ?? null,
      franchiseFee: input.franchiseFee ?? null,
      monthlyFee: input.monthlyFee ?? null,
      materialCost: input.materialCost ?? null,
      kitCost: input.kitCost ?? null,
      royalty: input.royalty ?? null,
      ciShare: input.ciShare ?? null,
      franchiseShare: input.franchiseShare ?? null,
      gstFranchiseFee: input.gstFranchiseFee ?? null,
      gstRoyalty: input.gstRoyalty ?? null,
      gstMaterialCost: input.gstMaterialCost ?? null,
      installment: input.installment ?? null,
      totalAmount: input.totalAmount ?? null,
      validFrom: null,
      validUntil: null,
      ciSignature: null,
      ciSignedAt: null,
      franchiseeSignature: null,
      franchiseeSignedAt: null,
      dateOfSigning: null,
      paymentId: null,
      createdBy: input.createdBy,
      updatedBy: null,
      pendingSince: null,
    });
  }

  /**
   * Admin updates payroll / terms on a Draft agreement.
   */
  updateTerms(terms: AgreementTermsUpdateInput, updatedBy: number): AgreementEntity {
    if (this.props.status !== AgreementStatus.Draft) {
      throw new AgreementInvalidTransitionError('updateTerms', this.props.status);
    }
    return new AgreementEntity({
      ...this.props,
      programId: terms.programId,
      franchiseFee: terms.franchiseFee,
      monthlyFee: terms.monthlyFee,
      materialCost: terms.materialCost,
      kitCost: terms.kitCost,
      royalty: terms.royalty,
      ciShare: terms.ciShare,
      franchiseShare: terms.franchiseShare,
      gstFranchiseFee: terms.gstFranchiseFee,
      gstRoyalty: terms.gstRoyalty,
      gstMaterialCost: terms.gstMaterialCost,
      installment: terms.installment,
      tenure: terms.tenure,
      expiresAt: terms.expiresAt,
      totalAmount: terms.totalAmount,
      updatedBy,
    });
  }

  /** Link fee payment after signature (pay-after-sign path). */
  linkPayment(paymentId: number): AgreementEntity {
    if (this.props.status !== AgreementStatus.Signed) {
      throw new AgreementInvalidTransitionError('linkPayment', this.props.status);
    }
    if (this.props.paymentId != null) {
      throw new AgreementPaymentAlreadyLinkedError();
    }
    return new AgreementEntity({ ...this.props, paymentId });
  }

  sendForSignature(updatedBy: number): AgreementEntity {
    if (this.props.status !== AgreementStatus.Draft) {
      throw new AgreementInvalidTransitionError('sendForSignature', this.props.status);
    }
    return new AgreementEntity({
      ...this.props,
      status: AgreementStatus.PendingSignature,
      updatedBy,
    });
  }

  sign(
    signaturePath: string,
    franchiseeId: number,
    paymentId: number | null,
    updatedBy: number,
  ): AgreementEntity {
    if (this.props.status !== AgreementStatus.PendingSignature) {
      throw new AgreementInvalidTransitionError('sign', this.props.status);
    }
    if (
      this.props.type === AgreementType.CI_AGREEMENT &&
      this.props.ciSignedAt == null
    ) {
      throw new AgreementInvalidTransitionError('sign-before-ci-signature', this.props.status);
    }
    if (this.props.franchiseeId !== franchiseeId) {
      throw new AgreementForbiddenError();
    }
    const signedAt = new Date();
    return new AgreementEntity({
      ...this.props,
      status: AgreementStatus.Signed,
      franchiseeSignature: signaturePath,
      franchiseeSignedAt: signedAt,
      dateOfSigning: signedAt,
      paymentId,
      updatedBy,
    });
  }

  ciSign(
    signaturePath: string,
    instructorId: number,
    updatedBy: number,
  ): AgreementEntity {
    if (this.props.type !== AgreementType.CI_AGREEMENT) {
      throw new AgreementInvalidTransitionError('ciSign', this.props.status);
    }
    if (this.props.status !== AgreementStatus.PendingSignature) {
      throw new AgreementInvalidTransitionError('ciSign', this.props.status);
    }
    if (this.props.courseInstructorId !== instructorId) {
      throw new AgreementForbiddenError();
    }
    const signedAt = new Date();
    return new AgreementEntity({
      ...this.props,
      ciSignature: signaturePath,
      ciSignedAt: signedAt,
      updatedBy,
    });
  }

  /**
   * New signature image while already Signed (e.g. franchisee replaces scan).
   * Does not change status or paymentId; does not re-trigger domain side effects.
   */
  replaceSignature(
    signaturePath: string,
    franchiseeId: number,
    updatedBy: number,
  ): AgreementEntity {
    if (this.props.status !== AgreementStatus.Signed) {
      throw new AgreementInvalidTransitionError(
        'replaceSignature',
        this.props.status,
      );
    }
    if (this.props.franchiseeId !== franchiseeId) {
      throw new AgreementForbiddenError();
    }
    const signedAt = new Date();
    return new AgreementEntity({
      ...this.props,
      franchiseeSignature: signaturePath,
      franchiseeSignedAt: signedAt,
      dateOfSigning: signedAt,
      updatedBy,
    });
  }

  voidAgreement(): AgreementEntity {
    if (
      this.props.status === AgreementStatus.Signed ||
      this.props.status === AgreementStatus.Expired
    ) {
      throw new CannotVoidSignedAgreementError();
    }
    return new AgreementEntity({ ...this.props, status: AgreementStatus.Void });
  }

  /** Mark agreement as expired (e.g. tenure lapsed or admin action). */
  markExpired(updatedBy: number): AgreementEntity {
    if (
      this.props.status !== AgreementStatus.Draft &&
      this.props.status !== AgreementStatus.PendingSignature &&
      this.props.status !== AgreementStatus.Signed
    ) {
      throw new AgreementInvalidTransitionError('markExpired', this.props.status);
    }
    return new AgreementEntity({
      ...this.props,
      status: AgreementStatus.Expired,
      updatedBy,
    });
  }

  assertSignedForPayment(): void {
    if (this.props.status !== AgreementStatus.Signed) {
      throw new AgreementInvalidTransitionError('initiate payment for', this.props.status);
    }
  }

  toProps(): AgreementProps {
    return { ...this.props };
  }
}
