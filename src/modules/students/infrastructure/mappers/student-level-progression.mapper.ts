import { StudentLevelProgression } from "../persistence/student-level-progression.model";
import {
  StudentLevelProgressionEntity,
  StudentLevelProgressionDispatchProps,
} from "../../domain/entities/student-level-progression.entity";

/**
 * Maps StudentLevelProgression (Sequelize model row) ↔ domain entity props.
 *
 * Currently the entity only carries dispatch-state fields, so this mapper is
 * narrow. Extend with `toFullProps` / `toFullEntity` if/when more invariants
 * move from the service into the entity.
 */
export class StudentLevelProgressionMapper {
  static toDispatchProps(
    row: StudentLevelProgression,
  ): StudentLevelProgressionDispatchProps {
    const p = row.get({ plain: true }) as any;
    return {
      id: p.id,
      studentId: p.studentId,
      levelId: p.levelId,
      certificateStatus: p.certificateStatus,
      certificateDispatchStatus:
        p.certificateDispatchStatus ?? "NOT_DISPATCHED",
      certificateDispatchedAt: p.certificateDispatchedAt ?? null,
      dispatchOrderId: p.dispatchOrderId ?? null,
    };
  }

  static toDispatchEntity(
    row: StudentLevelProgression,
  ): StudentLevelProgressionEntity {
    return StudentLevelProgressionEntity.reconstitute(
      this.toDispatchProps(row),
    );
  }
}
