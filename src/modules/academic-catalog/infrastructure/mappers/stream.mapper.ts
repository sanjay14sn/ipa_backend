import { Stream } from '../persistence/stream.model';
import { StreamEntity, StreamProps } from '../../domain/entities/stream.entity';

export class StreamMapper {
  static toDomain(model: Stream): StreamEntity {
    const props: StreamProps = {
      id: model.id,
      name: model.name,
      programId: model.programId ?? null,
      minAge: model.minAge ?? null,
      maxAge: model.maxAge ?? null,
      displayOrder: model.displayOrder,
      description: model.description ?? null,
      isActive: model.isActive,
      hasStartingKit: model.hasStartingKit,
      createdBy: model.createdBy,
      updatedBy: model.updatedBy,
    };
    return StreamEntity.reconstitute(props);
  }

  static toCreateValues(entity: StreamEntity): Record<string, unknown> {
    const p = entity.toProps();
    return {
      name: p.name,
      programId: p.programId,
      minAge: p.minAge,
      maxAge: p.maxAge,
      displayOrder: p.displayOrder,
      description: p.description,
      isActive: p.isActive,
      hasStartingKit: p.hasStartingKit,
      createdBy: p.createdBy,
      updatedBy: p.updatedBy,
    };
  }

  static toUpdateValues(entity: StreamEntity): Record<string, unknown> {
    const p = entity.toProps();
    return {
      name: p.name,
      programId: p.programId,
      minAge: p.minAge,
      maxAge: p.maxAge,
      displayOrder: p.displayOrder,
      description: p.description,
      isActive: p.isActive,
      hasStartingKit: p.hasStartingKit,
      updatedBy: p.updatedBy,
    };
  }
}
