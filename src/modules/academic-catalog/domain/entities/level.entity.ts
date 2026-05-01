import { ErrorException } from "@shared/errors/error-exception";

export interface LevelProps {
  id: number;
  programId: number;
  streamId: number;
  name: string;
  code: string;
  displayOrder: number;
  totalMarks: number;
  passMark: number;
  durationInMonths: number;
  ciTrainingLevelId: number | null;
  isActive: boolean;
  createdBy: number;
  updatedBy: number;
}

export type LevelUpdatePatch = Partial<
  Pick<
    LevelProps,
    | "name"
    | "code"
    | "streamId"
    | "programId"
    | "displayOrder"
    | "totalMarks"
    | "passMark"
    | "durationInMonths"
    | "ciTrainingLevelId"
    | "isActive"
  >
>;

export class LevelEntity {
  private constructor(private readonly props: LevelProps) {}

  static create(input: {
    name: string;
    code: string;
    streamId: number;
    programId: number;
    displayOrder: number;
    totalMarks: number;
    passMark: number;
    durationInMonths?: number;
    ciTrainingLevelId?: number | null;
    isActive?: boolean;
    createdBy: number;
    updatedBy: number;
  }): LevelEntity {
    if (input.passMark > input.totalMarks) {
      throw new ErrorException(
        "BAD_REQUEST",
        "passMark cannot exceed totalMarks",
      );
    }
    return new LevelEntity({
      id: 0,
      name: input.name,
      code: input.code,
      streamId: input.streamId,
      programId: input.programId,
      displayOrder: input.displayOrder,
      totalMarks: input.totalMarks,
      passMark: input.passMark,
      durationInMonths: input.durationInMonths ?? 3,
      ciTrainingLevelId: input.ciTrainingLevelId ?? null,
      isActive: input.isActive ?? true,
      createdBy: input.createdBy,
      updatedBy: input.updatedBy,
    });
  }

  static reconstitute(props: LevelProps): LevelEntity {
    return new LevelEntity(props);
  }

  assertStreamBelongsToProgram(resolvedStreamProgramId: number | null): void {
    if (
      resolvedStreamProgramId != null &&
      resolvedStreamProgramId !== this.props.programId
    ) {
      throw new ErrorException(
        "BAD_REQUEST",
        "Stream does not belong to this program",
      );
    }
  }

  update(patch: LevelUpdatePatch, updatedBy: number): LevelEntity {
    const next: LevelProps = {
      ...this.props,
      ...patch,
      updatedBy,
    };
    if (next.passMark > next.totalMarks) {
      throw new ErrorException(
        "BAD_REQUEST",
        "passMark cannot exceed totalMarks",
      );
    }
    return new LevelEntity(next);
  }

  assignCiTrainingLevel(ciTrainingLevelId: number): LevelEntity {
    return new LevelEntity({ ...this.props, ciTrainingLevelId });
  }

  toProps(): LevelProps {
    return { ...this.props };
  }
}
