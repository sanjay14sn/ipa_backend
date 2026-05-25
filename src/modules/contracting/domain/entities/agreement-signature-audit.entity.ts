export type AuditAgreementKind = "franchisee_agreement" | "ci_agreement";
export type AuditSignerKind = "franchisee" | "course_instructor";
export type AuditSignatureMethod = "drawn" | "typed";

export interface AgreementSignatureAuditProps {
  id?: number;
  agreementKind: AuditAgreementKind;
  agreementId: number;
  signerKind: AuditSignerKind;
  signerId: number;
  signaturePath: string;
  signatureMethod: AuditSignatureMethod | null;
  consentVersion: string | null;
  ipAddress: string | null;
  userAgent: string | null;
  documentHashBefore: string | null;
  documentHashAfter: string | null;
  signedAt: Date;
}

export interface CreateAgreementSignatureAuditInput {
  agreementKind: AuditAgreementKind;
  agreementId: number;
  signerKind: AuditSignerKind;
  signerId: number;
  signaturePath: string;
  signatureMethod?: AuditSignatureMethod | null;
  consentVersion?: string | null;
  ipAddress?: string | null;
  userAgent?: string | null;
  documentHashBefore?: string | null;
}

/**
 * Write-only audit trail row. No business invariants — the entity exists so
 * application services can stay free of Sequelize model imports.
 */
export class AgreementSignatureAuditEntity {
  private constructor(private readonly props: AgreementSignatureAuditProps) {}

  static create(
    input: CreateAgreementSignatureAuditInput,
  ): AgreementSignatureAuditEntity {
    return new AgreementSignatureAuditEntity({
      agreementKind: input.agreementKind,
      agreementId: input.agreementId,
      signerKind: input.signerKind,
      signerId: input.signerId,
      signaturePath: input.signaturePath,
      signatureMethod: input.signatureMethod ?? null,
      consentVersion: input.consentVersion ?? null,
      ipAddress: input.ipAddress ?? null,
      userAgent: input.userAgent ?? null,
      documentHashBefore: input.documentHashBefore ?? null,
      documentHashAfter: null,
      signedAt: new Date(),
    });
  }

  static reconstitute(
    props: AgreementSignatureAuditProps,
  ): AgreementSignatureAuditEntity {
    return new AgreementSignatureAuditEntity(props);
  }

  toProps(): AgreementSignatureAuditProps {
    return { ...this.props };
  }
}
