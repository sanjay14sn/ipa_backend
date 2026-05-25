import { StreamTransition } from "../persistence/stream-transition.model";
import {
  StreamTransitionEntity,
  StreamTransitionProps,
} from "../../domain/entities/stream-transition.entity";

export class StreamTransitionMapper {
  static toDomain(model: StreamTransition): StreamTransitionEntity {
    const props: StreamTransitionProps = {
      id: model.id,
      programId: model.programId,
      fromStreamId: model.fromStreamId,
      toStreamId: model.toStreamId,
      toLevelDisplayOrder: model.toLevelDisplayOrder,
      createdBy: model.createdBy,
      updatedBy: model.updatedBy,
    };
    return StreamTransitionEntity.reconstitute(props);
  }

  static toCreateValues(
    entity: StreamTransitionEntity,
  ): Record<string, unknown> {
    const p = entity.toProps();
    return {
      programId: p.programId,
      fromStreamId: p.fromStreamId,
      toStreamId: p.toStreamId,
      toLevelDisplayOrder: p.toLevelDisplayOrder,
      createdBy: p.createdBy,
      updatedBy: p.updatedBy,
    };
  }

  static toUpdateValues(
    entity: StreamTransitionEntity,
  ): Record<string, unknown> {
    const p = entity.toProps();
    return {
      programId: p.programId,
      fromStreamId: p.fromStreamId,
      toStreamId: p.toStreamId,
      toLevelDisplayOrder: p.toLevelDisplayOrder,
      updatedBy: p.updatedBy,
    };
  }
}
