import { addMonths } from 'date-fns';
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

  /**
   * Dead code — no callers in production. Kept to avoid removing the static
   * factory entirely; updated minimally to compile after dropping validFrom/validUntil.
   */
  static create(input: {
    franchiseId: string;
    franchiseeId: number;
    courseInstructorId: number;
    programId: number | null;
    title: string;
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
      tenure: input.tenure ?? null,
      ciShare: input.ciShare ?? null,
      ciSigned: false,
      ciSignedAt: null,
      franchiseeSigned: false,
      franchiseeSignedAt: null,
      dateOfSigning: null,
      status: AgreementStatus.Approved,
      metadata: null,
      expiresAt: null,
    });
  }

  /**
   * Marks the CI agreement as signed by the instructor. Status stays Approved.
   * Caller (CIAgreementsService) must have persisted the signature onto course_instructor before calling this.
   * `signedAt` lets back-fill flows record a historical signing date; defaults to now for live signing.
   */
  ciSign(instructorId: number, signedAt?: Date): CIAgreementEntity {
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
      ciSignedAt: signedAt ?? new Date(),
    });
  }

  /**
   * Franchisee signs. Requires CI to have signed first. Transitions Approved → Valid.
   * Derives expiresAt = franchiseeSignedAt + tenure months (the binding moment).
   * `signedAt` lets back-fill flows record a historical signing date; defaults to now for live signing.
   */
  franchiseeSign(franchiseeId: number, signedAt?: Date): CIAgreementEntity {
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
    const date = signedAt ?? new Date();
    const expiresAt = this.props.tenure != null ? addMonths(date, this.props.tenure) : null;
    return new CIAgreementEntity({
      ...this.props,
      franchiseeSigned: true,
      franchiseeSignedAt: date,
      dateOfSigning: date,
      status: AgreementStatus.Valid,
      expiresAt,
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

  /**
   * System-driven expiry when expiresAt has passed. Allowed from Valid or Suspended.
   * Called by the daily scheduler — not an admin action.
   */
  expire(): CIAgreementEntity {
    if (
      this.props.status !== AgreementStatus.Valid &&
      this.props.status !== AgreementStatus.Suspended
    ) {
      throw new AgreementInvalidTransitionError('expire', this.props.status);
    }
    return new CIAgreementEntity({ ...this.props, status: AgreementStatus.Expired });
  }

  /**
   * Admin renews (extends) an Expired CI agreement WITHOUT re-signing.
   * Transitions Expired → Valid and derives a fresh expiresAt = effectiveDate + tenure.
   * The original signatures and signing dates are preserved — this extends the same
   * agreement rather than creating a new one. Each renewal is appended to
   * metadata.renewals for an audit trail.
   */
  renew(input: {
    tenure: number;
    effectiveDate: Date;
    by?: number | null;
  }): CIAgreementEntity {
    if (this.props.status !== AgreementStatus.Expired) {
      throw new AgreementInvalidTransitionError("renew", this.props.status);
    }
    const expiresAt = addMonths(input.effectiveDate, input.tenure);
    const prior = Array.isArray((this.props.metadata as Record<string, unknown> | null)?.renewals)
      ? ((this.props.metadata as Record<string, unknown>).renewals as unknown[])
      : [];
    const entry = {
      at: new Date().toISOString(),
      effectiveDate: input.effectiveDate.toISOString(),
      oldExpiresAt: this.props.expiresAt ? this.props.expiresAt.toISOString() : null,
      oldTenure: this.props.tenure,
      newTenure: input.tenure,
      newExpiresAt: expiresAt.toISOString(),
      by: input.by ?? null,
    };
    return new CIAgreementEntity({
      ...this.props,
      tenure: input.tenure,
      status: AgreementStatus.Valid,
      expiresAt,
      metadata: { ...(this.props.metadata ?? {}), renewals: [...prior, entry] },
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
    if (
      this.props.status === AgreementStatus.Void ||
      this.props.status === AgreementStatus.Expired
    ) {
      return "EXPIRED";
    }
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
