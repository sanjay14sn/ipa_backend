import { CIAgreementStatus } from "@shared/enums/domain.enums";
import {
  AgreementForbiddenError,
  AgreementInvalidTransitionError,
} from "../../contracting.errors";

export { CIAgreementStatus };

export type CIAgreementPhase =
  | "PENDING_CI_SIGNATURE"
  | "PENDING_FRANCHISEE_SIGNATURE"
  | "SIGNED"
  | "EXPIRED";

export interface CIAgreementProps {
  id: number;
  franchiseId: string;
  franchiseeId: number;
  courseInstructorId: number;
  programId: number | null;
  title: string;
  validFrom: string | null;
  validUntil: string | null;
  tenure: number | null;
  ciShare: number | null;
  ciSigned: boolean;
  ciSignedAt: Date | null;
  franchiseeSignedAt: Date | null;
  dateOfSigning: Date | null;
  status: CIAgreementStatus;
  expiresAt: Date | null;
  createdAt?: Date | null;
  updatedAt?: Date | null;
}

export class CIAgreementEntity {
  private constructor(private readonly props: CIAgreementProps) {}

  static reconstitute(props: CIAgreementProps): CIAgreementEntity {
    return new CIAgreementEntity(props);
  }

  static create(input: {
    franchiseId: string;
    franchiseeId: number;
    courseInstructorId: number;
    programId: number | null;
    title: string;
    validFrom: string;
    validUntil: string;
    tenure?: number | null;
    ciShare?: number | null;
  }): CIAgreementEntity {
    return new CIAgreementEntity({
      id: 0,
      franchiseId: input.franchiseId,
      franchiseeId: input.franchiseeId,
      courseInstructorId: input.courseInstructorId,
      programId: input.programId ?? null,
      title: input.title,
      validFrom: input.validFrom,
      validUntil: input.validUntil,
      tenure: input.tenure ?? null,
      ciShare: input.ciShare ?? null,
      ciSigned: false,
      ciSignedAt: null,
      franchiseeSignedAt: null,
      dateOfSigning: null,
      status: CIAgreementStatus.PendingCISignature,
      expiresAt: new Date(`${input.validUntil}T23:59:59.000Z`),
    });
  }

  /**
   * Marks the CI agreement as signed by the instructor.
   * Caller (CIAgreementsService) must have persisted the signature onto course_instructor before calling this.
   */
  ciSign(instructorId: number): CIAgreementEntity {
    if (this.props.status !== CIAgreementStatus.PendingCISignature) {
      throw new AgreementInvalidTransitionError("ciSign", this.props.status);
    }
    if (this.props.courseInstructorId !== instructorId) {
      throw new AgreementForbiddenError();
    }
    const signedAt = new Date();
    return new CIAgreementEntity({
      ...this.props,
      ciSigned: true,
      ciSignedAt: signedAt,
      status: CIAgreementStatus.PendingFranchiseeSignature,
    });
  }

  franchiseeSign(franchiseeId: number): CIAgreementEntity {
    if (this.props.status !== CIAgreementStatus.PendingFranchiseeSignature) {
      throw new AgreementInvalidTransitionError(
        "franchiseeSign",
        this.props.status,
      );
    }
    if (this.props.franchiseeId !== franchiseeId) {
      throw new AgreementForbiddenError();
    }
    const signedAt = new Date();
    return new CIAgreementEntity({
      ...this.props,
      franchiseeSignedAt: signedAt,
      dateOfSigning: signedAt,
      status: CIAgreementStatus.Signed,
    });
  }

  get phase(): CIAgreementPhase {
    switch (this.props.status) {
      case CIAgreementStatus.PendingCISignature:
        return "PENDING_CI_SIGNATURE";
      case CIAgreementStatus.PendingFranchiseeSignature:
        return "PENDING_FRANCHISEE_SIGNATURE";
      case CIAgreementStatus.Signed:
        return "SIGNED";
      case CIAgreementStatus.Expired:
        return "EXPIRED";
      default:
        return "PENDING_CI_SIGNATURE";
    }
  }

  toProps(): CIAgreementProps {
    return { ...this.props };
  }
}
