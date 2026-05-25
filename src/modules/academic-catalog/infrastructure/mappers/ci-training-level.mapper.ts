import { CITrainingLevel } from "../persistence/ci-training-level.model";
import {
  CITrainingLevelEntity,
  CITrainingLevelProps,
} from "../../domain/entities/ci-training-level.entity";

export class CITrainingLevelMapper {
  static toDomain(model: CITrainingLevel): CITrainingLevelEntity {
    const props: CITrainingLevelProps = {
      id: model.id,
      programId: model.programId,
      name: model.name,
      code: model.code,
      description: model.description,
      durationInDays: model.durationInDays,
      fee: Number(model.fee),
      theoryTotalMarks: model.theoryTotalMarks,
      theoryPassMark: model.theoryPassMark,
      practicalTotalMarks: model.practicalTotalMarks,
      practicalPassMark: model.practicalPassMark,
      practicalMarksRequired: model.practicalMarksRequired,
      displayOrder: model.displayOrder,
      isActive: model.isActive,
      createdBy: model.createdBy,
      updatedBy: model.updatedBy,
    };
    return CITrainingLevelEntity.reconstitute(props);
  }

  static toCreateValues(
    entity: CITrainingLevelEntity,
  ): Record<string, unknown> {
    const p = entity.toProps();
    return {
      programId: p.programId,
      name: p.name,
      code: p.code,
      description: p.description,
      durationInDays: p.durationInDays,
      fee: p.fee,
      theoryTotalMarks: p.theoryTotalMarks,
      theoryPassMark: p.theoryPassMark,
      practicalTotalMarks: p.practicalTotalMarks,
      practicalPassMark: p.practicalPassMark,
      practicalMarksRequired: p.practicalMarksRequired,
      displayOrder: p.displayOrder,
      isActive: p.isActive,
      createdBy: p.createdBy,
      updatedBy: p.updatedBy,
    };
  }

  static toUpdateValues(
    entity: CITrainingLevelEntity,
  ): Record<string, unknown> {
    const p = entity.toProps();
    return {
      name: p.name,
      code: p.code,
      description: p.description,
      durationInDays: p.durationInDays,
      fee: p.fee,
      theoryTotalMarks: p.theoryTotalMarks,
      theoryPassMark: p.theoryPassMark,
      practicalTotalMarks: p.practicalTotalMarks,
      practicalPassMark: p.practicalPassMark,
      practicalMarksRequired: p.practicalMarksRequired,
      displayOrder: p.displayOrder,
      isActive: p.isActive,
      updatedBy: p.updatedBy,
    };
  }
}
