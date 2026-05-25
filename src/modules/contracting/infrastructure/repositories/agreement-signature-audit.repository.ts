import { Inject, Injectable } from "@nestjs/common";
import { Sequelize, Transaction } from "@sequelize/core";
import { BaseRepository } from "@shared/repository/base.repository";
import { AgreementSignatureAudit } from "../persistence/agreement-signature-audit.model";
import {
  AgreementSignatureAuditEntity,
  AgreementSignatureAuditProps,
  AuditAgreementKind,
} from "../../domain/entities/agreement-signature-audit.entity";

@Injectable()
export class AgreementSignatureAuditRepository extends BaseRepository<
  AgreementSignatureAudit,
  number
> {
  constructor(@Inject("SEQUELIZE") s: Sequelize) {
    super(AgreementSignatureAudit, s);
  }

  async record(
    entity: AgreementSignatureAuditEntity,
    options: { transaction?: Transaction } = {},
  ): Promise<AgreementSignatureAuditProps> {
    const props = entity.toProps();
    const row = await this.create(
      {
        agreementKind: props.agreementKind,
        agreementId: props.agreementId,
        signerKind: props.signerKind,
        signerId: props.signerId,
        signaturePath: props.signaturePath,
        signatureMethod: props.signatureMethod,
        consentVersion: props.consentVersion,
        ipAddress: props.ipAddress,
        userAgent: props.userAgent,
        documentHashBefore: props.documentHashBefore,
        documentHashAfter: props.documentHashAfter,
        signedAt: props.signedAt,
      } as Partial<AgreementSignatureAudit>,
      options,
    );
    return {
      id: row.id,
      agreementKind: row.agreementKind,
      agreementId: row.agreementId,
      signerKind: row.signerKind,
      signerId: row.signerId,
      signaturePath: row.signaturePath,
      signatureMethod: row.signatureMethod,
      consentVersion: row.consentVersion,
      ipAddress: row.ipAddress,
      userAgent: row.userAgent,
      documentHashBefore: row.documentHashBefore,
      documentHashAfter: row.documentHashAfter,
      signedAt: row.signedAt,
    };
  }

  async updateDocumentHashAfter(id: number, hash: string): Promise<void> {
    await this.update({ id }, {
      documentHashAfter: hash,
    } as Partial<AgreementSignatureAudit>);
  }

  async findLatestForAgreement(
    agreementKind: AuditAgreementKind,
    agreementId: number,
  ): Promise<AgreementSignatureAuditProps | null> {
    const row = await this.findOne({ agreementKind, agreementId } as any, {
      order: [["signedAt", "DESC"]],
    });
    if (!row) return null;
    return {
      id: row.id,
      agreementKind: row.agreementKind,
      agreementId: row.agreementId,
      signerKind: row.signerKind,
      signerId: row.signerId,
      signaturePath: row.signaturePath,
      signatureMethod: row.signatureMethod,
      consentVersion: row.consentVersion,
      ipAddress: row.ipAddress,
      userAgent: row.userAgent,
      documentHashBefore: row.documentHashBefore,
      documentHashAfter: row.documentHashAfter,
      signedAt: row.signedAt,
    };
  }
}
