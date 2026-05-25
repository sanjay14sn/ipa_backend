import { Program } from "../persistence/program.model";
import {
  ProgramEntity,
  ProgramProps,
} from "../../domain/entities/program.entity";

export class ProgramMapper {
  static toDomain(model: Program): ProgramEntity {
    const props: ProgramProps = {
      id: model.id,
      name: model.name,
      code: model.code ?? null,
      description: model.description ?? null,
      isActive: model.isActive,
      createdBy: model.createdBy,
      updatedBy: model.updatedBy,
    };
    return ProgramEntity.reconstitute(props);
  }

  static toCreateValues(entity: ProgramEntity): Record<string, unknown> {
    const p = entity.toProps();
    return {
      name: p.name,
      code: p.code,
      description: p.description,
      isActive: p.isActive,
      createdBy: p.createdBy,
      updatedBy: p.updatedBy,
    };
  }

  static toUpdateValues(entity: ProgramEntity): Record<string, unknown> {
    const p = entity.toProps();
    return {
      name: p.name,
      code: p.code,
      description: p.description,
      isActive: p.isActive,
      updatedBy: p.updatedBy,
    };
  }
}
