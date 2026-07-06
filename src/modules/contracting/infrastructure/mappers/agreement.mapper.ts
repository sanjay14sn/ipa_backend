import { Agreement } from "../persistence/agreement.model";
import {
  AgreementEntity,
  AgreementProps,
} from "../../domain/entities/agreement.entity";

export class AgreementMapper {
  static toDomain(model: Agreement): AgreementEntity {
    const props: AgreementProps = {
      id: model.id,
      type: model.type,
      status: model.status,
      signed: model.signed ?? false,
      franchiseId: model.franchiseId,
      franchiseeId: model.franchiseeId,
      courseInstructorId: model.courseInstructorId ?? null,
      programId: model.programId != null ? Number(model.programId) : null,
      title: model.title,
      notes: model.notes ?? null,
      metadata: model.metadata ?? null,
      contentTemplateId:
        model.contentTemplateId != null
          ? Number(model.contentTemplateId)
          : null,
      tenure: model.tenure ?? null,
      expiresAt: model.expiresAt ?? null,
      franchiseFee:
        model.franchiseFee != null ? Number(model.franchiseFee) : null,
      monthlyFee: model.monthlyFee != null ? Number(model.monthlyFee) : null,
      materialCost:
        model.materialCost != null ? Number(model.materialCost) : null,
      kitCost: model.kitCost != null ? Number(model.kitCost) : null,
      royalty: model.royalty != null ? Number(model.royalty) : null,
      ciShare: model.ciShare != null ? Number(model.ciShare) : null,
      franchiseShare:
        model.franchiseShare != null ? Number(model.franchiseShare) : null,
      gstFranchiseFee: model.gstFranchiseFee ?? null,
      gstRoyalty: model.gstRoyalty ?? null,
      gstMaterialCost: model.gstMaterialCost ?? null,
      installment: model.installment ?? null,
      franchiseKitOrderId: model.franchiseKitOrderId ?? null,
      materialsDispatched: model.materialsDispatched ?? false,
      materialsDispatchedAt: model.materialsDispatchedAt ?? null,
      franchiseeSignedAt: model.franchiseeSignedAt ?? null,
      dateOfSigning: model.dateOfSigning ?? null,
      // Read-only here: deliberately NOT mirrored in toPersistence. The
      // AGREEMENT_SIGNED listener writes this column asynchronously via
      // AgreementRepository.updateSignedPdfPath; if toPersistence carried it,
      // any concurrent entity save() (e.g. linkPayment) loaded before the
      // listener finished would overwrite the path back to null.
      signedPdfPath: model.signedPdfPath ?? null,
      createdAt: (model as { createdAt?: Date | null }).createdAt ?? null,
      paymentId: model.paymentId ?? null,
      createdBy: model.createdBy ?? null,
      updatedBy: model.updatedBy ?? null,
      pendingSince: (model as { updatedAt?: Date | null }).updatedAt ?? null,
    };
    return AgreementEntity.reconstitute(props);
  }

  static toPersistence(entity: AgreementEntity): Record<string, unknown> {
    const p = entity.toProps();
    return {
      type: p.type,
      status: p.status,
      signed: p.signed,
      franchiseId: p.franchiseId,
      franchiseeId: p.franchiseeId,
      courseInstructorId: p.courseInstructorId,
      programId: p.programId,
      title: p.title,
      notes: p.notes,
      metadata: p.metadata,
      contentTemplateId: p.contentTemplateId,
      tenure: p.tenure,
      expiresAt: p.expiresAt,
      franchiseFee: p.franchiseFee,
      monthlyFee: p.monthlyFee,
      materialCost: p.materialCost,
      kitCost: p.kitCost,
      royalty: p.royalty,
      ciShare: p.ciShare,
      franchiseShare: p.franchiseShare,
      gstFranchiseFee: p.gstFranchiseFee,
      gstRoyalty: p.gstRoyalty,
      gstMaterialCost: p.gstMaterialCost,
      installment: p.installment,
      franchiseKitOrderId: p.franchiseKitOrderId,
      materialsDispatched: p.materialsDispatched,
      materialsDispatchedAt: p.materialsDispatchedAt,
      franchiseeSignedAt: p.franchiseeSignedAt,
      dateOfSigning: p.dateOfSigning,
      paymentId: p.paymentId,
      createdBy: p.createdBy,
      updatedBy: p.updatedBy,
    };
  }
}
