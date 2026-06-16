import { ProgramAgreementTemplate } from "../persistence/program-agreement-template.model";
import {
  ProgramAgreementTemplateEntity,
  ProgramAgreementTemplateProps,
} from "../../domain/entities/program-agreement-template.entity";

export class ProgramAgreementTemplateMapper {
  static toDomain(
    model: ProgramAgreementTemplate,
  ): ProgramAgreementTemplateEntity {
    const props: ProgramAgreementTemplateProps = {
      id: model.id,
      programId: model.programId ?? null,
      kind: model.kind,
      version: model.version,
      content: model.content,
      isCurrent: model.isCurrent,
      createdBy: model.createdBy ?? 0,
      updatedBy: model.updatedBy ?? 0,
      createdAt: (model as any).createdAt ?? null,
      updatedAt: (model as any).updatedAt ?? null,
    };
    return ProgramAgreementTemplateEntity.reconstitute(props);
  }

  static toCreateValues(
    entity: ProgramAgreementTemplateEntity,
  ): Record<string, unknown> {
    const p = entity.toProps();
    return {
      programId: p.programId,
      kind: p.kind,
      version: p.version,
      content: p.content,
      isCurrent: p.isCurrent,
      createdBy: p.createdBy,
      updatedBy: p.updatedBy,
    };
  }
}
