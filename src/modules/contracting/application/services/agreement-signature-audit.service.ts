import { Injectable } from "@nestjs/common";
import { Transaction } from "@sequelize/core";
import * as crypto from "crypto";
import { AgreementSignatureAuditRepository } from "../../infrastructure/repositories/agreement-signature-audit.repository";
import {
  AgreementSignatureAuditEntity,
  AuditAgreementKind,
  AuditSignerKind,
  AuditSignatureMethod,
} from "../../domain/entities/agreement-signature-audit.entity";

export interface RecordSigningInput {
  agreementKind: AuditAgreementKind;
  agreementId: number;
  signerKind: AuditSignerKind;
  signerId: number;
  signaturePath: string;
  signatureMethod?: AuditSignatureMethod | null;
  consentVersion?: string | null;
  ipAddress?: string | null;
  userAgent?: string | null;
  /**
   * Snapshot of the agreement payload (or any deterministic representation of
   * the document the user is signing) BEFORE the signature is applied. Hashed
   * with SHA-256 by the service so callers don't need to import `crypto`.
   */
  documentSnapshotBefore?: string | Buffer | null;
}

@Injectable()
export class AgreementSignatureAuditService {
  constructor(private readonly repo: AgreementSignatureAuditRepository) {}

  /**
   * Write a single audit row inside the caller's transaction. Returns the
   * inserted id so the caller can update `documentHashAfter` after the PDF
   * is rendered.
   */
  async record(
    input: RecordSigningInput,
    options: { transaction?: Transaction } = {},
  ): Promise<number> {
    const entity = AgreementSignatureAuditEntity.create({
      agreementKind: input.agreementKind,
      agreementId: input.agreementId,
      signerKind: input.signerKind,
      signerId: input.signerId,
      signaturePath: input.signaturePath,
      signatureMethod: input.signatureMethod ?? null,
      consentVersion: input.consentVersion ?? null,
      ipAddress: input.ipAddress ?? null,
      userAgent: input.userAgent ?? null,
      documentHashBefore: this.hash(input.documentSnapshotBefore),
    });
    const saved = await this.repo.record(entity, options);
    return saved.id ?? 0;
  }

  /**
   * Record the post-render hash of the signed PDF so the audit row carries
   * both before/after fingerprints (the tamper-evidence chain).
   */
  async recordDocumentHashAfter(
    auditId: number,
    pdfBuffer: Buffer,
  ): Promise<void> {
    if (auditId <= 0) return;
    const hash = crypto.createHash("sha256").update(pdfBuffer).digest("hex");
    await this.repo.updateDocumentHashAfter(auditId, hash);
  }

  private hash(value: string | Buffer | null | undefined): string | null {
    if (value == null) return null;
    const buf = typeof value === "string" ? Buffer.from(value, "utf-8") : value;
    return crypto.createHash("sha256").update(buf).digest("hex");
  }
}
