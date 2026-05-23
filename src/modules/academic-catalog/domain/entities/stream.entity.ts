import { ErrorException } from '@shared/errors/error-exception';
import { StreamHasLevelsError } from '../../academic-catalog.errors';

export interface StreamProps {
  id: number;
  name: string;
  programId: number | null;
  minAge: number | null;
  maxAge: number | null;
  displayOrder: number;
  description: string | null;
  isActive: boolean;
  hasStartingKit: boolean;
  createdBy: number;
  updatedBy: number;
}

export type StreamUpdatePatch = Partial<
  Pick<
    StreamProps,
    | 'name'
    | 'programId'
    | 'minAge'
    | 'maxAge'
    | 'displayOrder'
    | 'description'
    | 'isActive'
    | 'hasStartingKit'
  >
>;

export class StreamEntity {
  private constructor(private readonly props: StreamProps) {}

  static create(input: {
    name: string;
    programId: number;
    minAge?: number | null;
    maxAge?: number | null;
    displayOrder?: number;
    description?: string | null;
    isActive?: boolean;
    hasStartingKit?: boolean;
    createdBy: number;
    updatedBy: number;
  }): StreamEntity {
    StreamEntity.assertAgeRange(input.minAge ?? null, input.maxAge ?? null);
    return new StreamEntity({
      id: 0,
      name: input.name,
      programId: input.programId,
      minAge: input.minAge ?? null,
      maxAge: input.maxAge ?? null,
      displayOrder: input.displayOrder ?? 0,
      description: input.description ?? null,
      isActive: input.isActive ?? true,
      hasStartingKit: input.hasStartingKit ?? true,
      createdBy: input.createdBy,
      updatedBy: input.updatedBy,
    });
  }

  static reconstitute(props: StreamProps): StreamEntity {
    return new StreamEntity(props);
  }

  private static assertAgeRange(
    minAge: number | null,
    maxAge: number | null,
  ): void {
    if (
      minAge != null &&
      maxAge != null &&
      minAge > maxAge
    ) {
      throw new ErrorException('BAD_REQUEST', 'minAge cannot exceed maxAge');
    }
  }

  update(patch: StreamUpdatePatch, updatedBy: number): StreamEntity {
    const next: StreamProps = {
      ...this.props,
      ...patch,
      updatedBy,
    };
    StreamEntity.assertAgeRange(next.minAge, next.maxAge);
    return new StreamEntity(next);
  }

  assertCanDelete(levelCount: number): void {
    if (levelCount > 0) throw new StreamHasLevelsError();
  }

  toProps(): StreamProps {
    return { ...this.props };
  }
}
