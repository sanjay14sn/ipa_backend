import { AgreementStatus } from "@shared/enums/domain.enums";
import {
  AgreementForbiddenError,
  AgreementInvalidTransitionError,
} from "../../contracting.errors";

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
  franchiseeSigned: boolean;
  franchiseeSignedAt: Date | null;
  dateOfSigning: Date | null;
  status: AgreementStatus;
  metadata: Record<string, unknown> | null;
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
      franchiseeSigned: false,
      franchiseeSignedAt: null,
      dateOfSigning: null,
      status: AgreementStatus.Approved,
      metadata: null,
      expiresAt: new Date(`${input.validUntil}T23:59:59.000Z`),
    });
  }

  /**
   * Marks the CI agreement as signed by the instructor. Status stays Approved.
   * Caller (CIAgreementsService) must have persisted the signature onto course_instructor before calling this.
   */
  ciSign(instructorId: number): CIAgreementEntity {
    if (this.props.status !== AgreementStatus.Approved) {
      throw new AgreementInvalidTransitionError("ciSign", this.props.status);
    }
    if (this.props.ciSigned) {
      throw new AgreementInvalidTransitionError("ciSign (already signed)", this.props.status);
    }
    if (this.props.courseInstructorId !== instructorId) {
      throw new AgreementForbiddenError();
    }
    return new CIAgreementEntity({
      ...this.props,
      ciSigned: true,
      ciSignedAt: new Date(),
    });
  }

  /** Franchisee signs. Requires CI to have signed first. Transitions Approved → Valid. */
  franchiseeSign(franchiseeId: number): CIAgreementEntity {
    if (this.props.status !== AgreementStatus.Approved) {
      throw new AgreementInvalidTransitionError("franchiseeSign", this.props.status);
    }
    if (!this.props.ciSigned) {
      throw new AgreementInvalidTransitionError(
        "franchiseeSign (CI must sign first)",
        this.props.status,
      );
    }
    if (this.props.franchiseeSigned) {
      throw new AgreementInvalidTransitionError("franchiseeSign (already signed)", this.props.status);
    }
    if (this.props.franchiseeId !== franchiseeId) {
      throw new AgreementForbiddenError();
    }
    const signedAt = new Date();
    return new CIAgreementEntity({
      ...this.props,
      franchiseeSigned: true,
      franchiseeSignedAt: signedAt,
      dateOfSigning: signedAt,
      status: AgreementStatus.Valid,
    });
  }

  /** Admin temporarily suspends a Valid CI agreement. */
  suspend(reason?: string | null): CIAgreementEntity {
    if (this.props.status !== AgreementStatus.Valid) {
      throw new AgreementInvalidTransitionError("suspend", this.props.status);
    }
    const metadata = reason
      ? { ...(this.props.metadata ?? {}), suspendReason: reason }
      : this.props.metadata;
    return new CIAgreementEntity({
      ...this.props,
      status: AgreementStatus.Suspended,
      metadata,
    });
  }

  /** Admin reactivates a Suspended CI agreement back to Valid. */
  reactivate(): CIAgreementEntity {
    if (this.props.status !== AgreementStatus.Suspended) {
      throw new AgreementInvalidTransitionError("reactivate", this.props.status);
    }
    const metadata = { ...(this.props.metadata ?? {}) };
    delete (metadata as Record<string, unknown>).suspendReason;
    return new CIAgreementEntity({
      ...this.props,
      status: AgreementStatus.Valid,
      metadata: Object.keys(metadata).length === 0 ? null : metadata,
    });
  }

  /** Admin permanently voids a CI agreement. Allowed from any non-Void status. */
  voidAgreement(reason?: string | null): CIAgreementEntity {
    if (this.props.status === AgreementStatus.Void) {
      throw new AgreementInvalidTransitionError("void (already void)", this.props.status);
    }
    const metadata = reason
      ? { ...(this.props.metadata ?? {}), voidReason: reason }
      : this.props.metadata;
    return new CIAgreementEntity({
      ...this.props,
      status: AgreementStatus.Void,
      metadata,
    });
  }

  get phase(): CIAgreementPhase {
    if (this.props.status === AgreementStatus.Void) return "EXPIRED";
    if (
      this.props.status === AgreementStatus.Valid ||
      this.props.status === AgreementStatus.Suspended
    ) {
      return "SIGNED";
    }
    if (this.props.status === AgreementStatus.Approved && this.props.ciSigned) {
      return "PENDING_FRANCHISEE_SIGNATURE";
    }
    return "PENDING_CI_SIGNATURE";
  }

  toProps(): CIAgreementProps {
    return { ...this.props };
  }
}
