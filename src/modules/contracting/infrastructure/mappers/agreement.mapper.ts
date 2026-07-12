import { Agreement } from "../persistence/agreement.model";
import { AgreementSignatory } from "../persistence/agreement-signatory.model";
import {
  AgreementEntity,
  AgreementProps,
} from "../../domain/entities/agreement.entity";
import {
  AgreementSignatoryEntity,
  AgreementSignatoryProps,
} from "../../domain/entities/agreement-signatory.entity";
import {
  isFranchiseTerms,
  parseAgreementTerms,
} from "../../domain/value-objects/agreement-terms";

/**
 * The flat wire/read shape every route and facade returns. Terms are spread
 * into the legacy flat fields (FE + receivables/billing prop reads survive the
 * column drop unchanged); signing state is derived from the signatory rows.
 */
export type AgreementRecord = ReturnType<typeof AgreementMapper.toPlain>;

export class AgreementMapper {
  static signatoryToDomain(row: AgreementSignatory): AgreementSignatoryEntity {
    const props: AgreementSignatoryProps = {
      id: row.id,
      agreementId: row.agreementId,
      role: row.role,
      signerId: row.signerId ?? null,
      signOrder: row.signOrder,
      signedAt: row.signedAt ?? null,
      signaturePath: row.signaturePath ?? null,
      signatureMethod: row.signatureMethod ?? null,
      consentVersion: row.consentVersion ?? null,
      ipAddress: row.ipAddress ?? null,
      userAgent: row.userAgent ?? null,
      inheritedFromAgreementId: row.inheritedFromAgreementId ?? null,
    };
    return AgreementSignatoryEntity.reconstitute(props);
  }

  static toDomain(
    model: Agreement,
    signatoryRows?: AgreementSignatory[],
  ): AgreementEntity {
    const rows = signatoryRows ?? model.signatories ?? [];
    const props: AgreementProps = {
      id: model.id,
      kind: model.kind,
      origin: model.origin,
      status: model.status,
      franchiseId: model.franchiseId,
      franchiseeId: model.franchiseeId,
      programId: model.programId != null ? Number(model.programId) : null,
      courseInstructorId: model.courseInstructorId ?? null,
      supersedesId: model.supersedesId ?? null,
      title: model.title,
      notes: model.notes ?? null,
      metadata: model.metadata ?? null,
      contentTemplateId:
        model.contentTemplateId != null
          ? Number(model.contentTemplateId)
          : null,
      terms: parseAgreementTerms(model.kind, model.terms),
      tenure: model.tenure ?? null,
      activatedAt: model.activatedAt ?? null,
      expiresAt: model.expiresAt ?? null,
      signatories: [...rows]
        .sort((a, b) => a.signOrder - b.signOrder || a.id - b.id)
        .map((r) => AgreementMapper.signatoryToDomain(r)),
      franchiseKitOrderId: model.franchiseKitOrderId ?? null,
      materialsDispatched: model.materialsDispatched ?? false,
      materialsDispatchedAt: model.materialsDispatchedAt ?? null,
      // Read-only here: deliberately NOT mirrored in toPersistence. The
      // AGREEMENT_SIGNED listener writes this column asynchronously via
      // AgreementRepository.updateSignedPdfPath; if toPersistence carried it,
      // any concurrent entity save() loaded before the listener finished
      // would overwrite the path back to null.
      signedPdfPath: model.signedPdfPath ?? null,
      referenceCode: model.referenceCode ?? null,
      createdAt: (model as { createdAt?: Date | null }).createdAt ?? null,
      createdBy: model.createdBy ?? null,
      updatedBy: model.updatedBy ?? null,
      pendingSince: (model as { updatedAt?: Date | null }).updatedAt ?? null,
    };
    return AgreementEntity.reconstitute(props);
  }

  /** Root row columns (signatories persist separately via the repository). */
  static toPersistence(entity: AgreementEntity): Record<string, unknown> {
    const p = entity.toProps();
    return {
      kind: p.kind,
      origin: p.origin,
      status: p.status,
      franchiseId: p.franchiseId,
      franchiseeId: p.franchiseeId,
      programId: p.programId,
      courseInstructorId: p.courseInstructorId,
      supersedesId: p.supersedesId,
      title: p.title,
      notes: p.notes,
      metadata: p.metadata,
      contentTemplateId: p.contentTemplateId,
      terms: p.terms,
      tenure: p.tenure,
      activatedAt: p.activatedAt,
      expiresAt: p.expiresAt,
      franchiseKitOrderId: p.franchiseKitOrderId,
      materialsDispatched: p.materialsDispatched,
      materialsDispatchedAt: p.materialsDispatchedAt,
      createdBy: p.createdBy,
      updatedBy: p.updatedBy,
    };
  }

  static signatoryToPersistence(
    s: AgreementSignatoryEntity,
    agreementId: number,
  ): Record<string, unknown> {
    const p = s.toProps();
    return {
      agreementId,
      role: p.role,
      signerId: p.signerId,
      signOrder: p.signOrder,
      signedAt: p.signedAt,
      signaturePath: p.signaturePath,
      signatureMethod: p.signatureMethod,
      consentVersion: p.consentVersion,
      ipAddress: p.ipAddress,
      userAgent: p.userAgent,
      inheritedFromAgreementId: p.inheritedFromAgreementId,
    };
  }

  /**
   * Flatten props into the stable AgreementRecord: terms spread into legacy
   * flat fields + derived signing facts + signatories array. Every service
   * return and facade read goes through this.
   */
  static toPlain(entity: AgreementEntity) {
    const p = entity.toProps();
    const terms = p.terms;
    const franchise = isFranchiseTerms(p.kind, terms) ? terms : null;
    const ci = !franchise ? (terms as { ciShare: number | null; trainingPlan?: unknown }) : null;
    return {
      id: p.id,
      kind: p.kind,
      origin: p.origin,
      status: p.status,
      franchiseId: p.franchiseId,
      franchiseeId: p.franchiseeId,
      programId: p.programId,
      courseInstructorId: p.courseInstructorId,
      supersedesId: p.supersedesId,
      title: p.title,
      notes: p.notes,
      metadata: p.metadata,
      contentTemplateId: p.contentTemplateId ?? null,
      terms: p.terms,
      tenure: p.tenure,
      activatedAt: p.activatedAt,
      expiresAt: p.expiresAt,
      // legacy flat term fields (FE + cross-context prop reads)
      franchiseFee: franchise ? franchise.franchiseFee : null,
      monthlyFee: franchise ? franchise.monthlyFee : null,
      materialCost: franchise ? franchise.materialCost : null,
      kitCost: franchise ? franchise.kitCost : null,
      royalty: franchise ? franchise.royalty : null,
      ciShare: franchise ? franchise.ciShare : (ci?.ciShare ?? null),
      franchiseShare: franchise ? franchise.franchiseShare : null,
      gstFranchiseFee: franchise ? franchise.gst.franchiseFee : null,
      gstRoyalty: franchise ? franchise.gst.royalty : null,
      gstMaterialCost: franchise ? franchise.gst.materialCost : null,
      installment: franchise ? franchise.installment : null,
      installmentMonths: franchise ? (franchise.installmentMonths ?? null) : null,
      downPayment: franchise ? (franchise.downPayment ?? null) : null,
      trainingPlan: ci?.trainingPlan ?? null,
      // derived signing facts
      signed: entity.fullySigned,
      fullySigned: entity.fullySigned,
      franchiseeSignedAt: entity.franchiseeSignedAt,
      dateOfSigning: entity.dateOfSigning,
      signatories: p.signatories.map((s) => {
        const sp = s.toProps();
        return {
          role: sp.role,
          signerId: sp.signerId,
          signOrder: sp.signOrder,
          signedAt: sp.signedAt,
          signaturePath: sp.signaturePath,
          inheritedFromAgreementId: sp.inheritedFromAgreementId,
        };
      }),
      franchiseKitOrderId: p.franchiseKitOrderId,
      materialsDispatched: p.materialsDispatched,
      materialsDispatchedAt: p.materialsDispatchedAt,
      signedPdfPath: p.signedPdfPath ?? null,
      referenceCode: p.referenceCode ?? null,
      createdAt: p.createdAt ?? null,
      createdBy: p.createdBy,
      updatedBy: p.updatedBy,
      pendingSince: p.pendingSince ?? null,
    };
  }
}
