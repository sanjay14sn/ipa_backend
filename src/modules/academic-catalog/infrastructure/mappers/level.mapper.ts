import { Level } from "../persistence/level.model";
import { LevelEntity, LevelProps } from "../../domain/entities/level.entity";

export class LevelMapper {
  static toDomain(model: Level): LevelEntity {
    const props: LevelProps = {
      id: model.id,
      programId: model.programId,
      streamId: model.streamId,
      name: model.name,
      code: model.code,
      displayOrder: model.displayOrder,
      totalMarks: model.totalMarks,
      passMark: model.passMark,
      durationInMonths: model.durationInMonths,
      ciTrainingLevelId: model.ciTrainingLevelId,
      isActive: model.isActive,
      createdBy: model.createdBy,
      updatedBy: model.updatedBy,
    };
    return LevelEntity.reconstitute(props);
  }

  static toCreateValues(entity: LevelEntity): Record<string, unknown> {
    const p = entity.toProps();
    return {
      name: p.name,
      code: p.code,
      streamId: p.streamId,
      programId: p.programId,
      displayOrder: p.displayOrder,
      totalMarks: p.totalMarks,
      passMark: p.passMark,
      durationInMonths: p.durationInMonths,
      ciTrainingLevelId: p.ciTrainingLevelId,
      isActive: p.isActive,
      createdBy: p.createdBy,
      updatedBy: p.updatedBy,
    };
  }

  static toUpdateValues(entity: LevelEntity): Record<string, unknown> {
    const p = entity.toProps();
    return {
      name: p.name,
      code: p.code,
      streamId: p.streamId,
      programId: p.programId,
      displayOrder: p.displayOrder,
      totalMarks: p.totalMarks,
      passMark: p.passMark,
      durationInMonths: p.durationInMonths,
      ciTrainingLevelId: p.ciTrainingLevelId,
      isActive: p.isActive,
      updatedBy: p.updatedBy,
    };
  }
}
