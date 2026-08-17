/**
 * Child entity of the Agreement aggregate root — one required (or facsimile)
 * party on an agreement. Never loaded or persisted except through the root's
 * repository; referenced from outside the aggregate only as plain props.
 *
 * sign_order semantics: 0 = pre-signed facsimile (FRANCHISOR), >0 = required
 * signature in ascending order (CI flow: COURSE_INSTRUCTOR=1, FRANCHISEE=2).
 */

import { AgreementSignatoryRole } from "@shared/enums/domain.enums";
import { AgreementSignatoryAlreadySignedError } from "../../contracting.errors";

export interface AgreementSignatoryProps {
  id: number;
  agreementId: number;
  role: AgreementSignatoryRole;
  signerId: number | null;
  signOrder: number;
  signedAt: Date | null;
  signaturePath: string | null;
  signatureMethod: "drawn" | "typed" | null;
  consentVersion: string | null;
  ipAddress: string | null;
  userAgent: string | null;
  inheritedFromAgreementId: number | null;
}

export interface SignatureCaptureMeta {
  signedAt?: Date;
  signaturePath?: string | null;
  signatureMethod?: "drawn" | "typed" | null;
  consentVersion?: string | null;
  ipAddress?: string | null;
  userAgent?: string | null;
}

export class AgreementSignatoryEntity {
  private constructor(private props: AgreementSignatoryProps) {}

  /** New unsigned (or, with signedAt, pre-signed facsimile) signatory row. */
  static create(input: {
    role: AgreementSignatoryRole;
    signerId: number | null;
    signOrder: number;
    signedAt?: Date | null;
  }): AgreementSignatoryEntity {
    return new AgreementSignatoryEntity({
      id: 0,
      agreementId: 0,
      role: input.role,
      signerId: input.signerId,
      signOrder: input.signOrder,
      signedAt: input.signedAt ?? null,
      signaturePath: null,
      signatureMethod: null,
      consentVersion: null,
      ipAddress: null,
      userAgent: null,
      inheritedFromAgreementId: null,
    });
  }

  static reconstitute(props: AgreementSignatoryProps): AgreementSignatoryEntity {
    return new AgreementSignatoryEntity({ ...props });
  }

  /** CI renewal carry-forward: copy a signed row onto the successor agreement. */
  static inheritFrom(
    source: AgreementSignatoryEntity,
    predecessorAgreementId: number,
  ): AgreementSignatoryEntity {
    const s = source.props;
    return new AgreementSignatoryEntity({
      ...s,
      id: 0,
      agreementId: 0,
      inheritedFromAgreementId:
        s.inheritedFromAgreementId ?? predecessorAgreementId,
    });
  }

  get role(): AgreementSignatoryRole {
    return this.props.role;
  }

  get signerId(): number | null {
    return this.props.signerId;
  }

  get signOrder(): number {
    return this.props.signOrder;
  }

  get signedAt(): Date | null {
    return this.props.signedAt;
  }

  get isSigned(): boolean {
    return this.props.signedAt !== null;
  }

  /** Required signatures are the sign_order > 0 rows (facsimiles are order 0). */
  get isRequired(): boolean {
    return this.props.signOrder > 0;
  }

  applySignature(meta: SignatureCaptureMeta): AgreementSignatoryEntity {
    if (this.isSigned) {
      throw new AgreementSignatoryAlreadySignedError(this.props.role);
    }
    return new AgreementSignatoryEntity({
      ...this.props,
      signedAt: meta.signedAt ?? new Date(),
      signaturePath: meta.signaturePath ?? this.props.signaturePath,
      signatureMethod: meta.signatureMethod ?? null,
      consentVersion: meta.consentVersion ?? null,
      ipAddress: meta.ipAddress ?? null,
      userAgent: meta.userAgent ?? null,
    });
  }

  /** Replace the stored signature file without changing signing state. */
  withSignaturePath(path: string): AgreementSignatoryEntity {
    return new AgreementSignatoryEntity({ ...this.props, signaturePath: path });
  }

  /**
   * Superadmin correction: rewrite the captured signing date of an
   * already-signed row. Never signs an unsigned row — the aggregate guards
   * that before calling (a date rewrite must not fabricate a signature).
   */
  withSignedAt(signedAt: Date): AgreementSignatoryEntity {
    return new AgreementSignatoryEntity({ ...this.props, signedAt });
  }

  toProps(): AgreementSignatoryProps {
    return { ...this.props };
  }
}
