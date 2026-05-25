import { ErrorException } from "@shared/errors/error-exception";

export interface CITrainingLevelProps {
  id: number;
  programId: number;
  name: string;
  code: string;
  description: string | null;
  durationInDays: number;
  fee: number;
  theoryTotalMarks: number;
  theoryPassMark: number;
  practicalTotalMarks: number | null;
  practicalPassMark: number | null;
  practicalMarksRequired: boolean;
  displayOrder: number;
  isActive: boolean;
  createdBy: number;
  updatedBy: number;
}

export type CITrainingLevelUpdatePatch = Partial<
  Pick<
    CITrainingLevelProps,
    | "name"
    | "code"
    | "description"
    | "durationInDays"
    | "fee"
    | "theoryTotalMarks"
    | "theoryPassMark"
    | "practicalTotalMarks"
    | "practicalPassMark"
    | "practicalMarksRequired"
    | "displayOrder"
    | "isActive"
  >
>;

export class CITrainingLevelEntity {
  private constructor(private readonly props: CITrainingLevelProps) {}

  static create(input: {
    programId: number;
    name: string;
    code: string;
    description?: string | null;
    durationInDays: number;
    fee?: number;
    theoryTotalMarks?: number;
    theoryPassMark?: number;
    practicalTotalMarks?: number | null;
    practicalPassMark?: number | null;
    practicalMarksRequired?: boolean;
    displayOrder: number;
    isActive?: boolean;
    createdBy: number;
    updatedBy: number;
  }): CITrainingLevelEntity {
    const props: CITrainingLevelProps = {
      id: 0,
      programId: input.programId,
      name: input.name,
      code: input.code,
      description: input.description?.trim() || null,
      durationInDays: input.durationInDays,
      fee: input.fee ?? 0,
      theoryTotalMarks: input.theoryTotalMarks ?? 100,
      theoryPassMark: input.theoryPassMark ?? 40,
      practicalTotalMarks: input.practicalTotalMarks ?? null,
      practicalPassMark: input.practicalPassMark ?? null,
      practicalMarksRequired: input.practicalMarksRequired ?? false,
      displayOrder: input.displayOrder,
      isActive: input.isActive ?? true,
      createdBy: input.createdBy,
      updatedBy: input.updatedBy,
    };
    CITrainingLevelEntity.validate(props);
    return new CITrainingLevelEntity(props);
  }

  static reconstitute(props: CITrainingLevelProps): CITrainingLevelEntity {
    CITrainingLevelEntity.validate(props);
    return new CITrainingLevelEntity(props);
  }

  update(
    patch: CITrainingLevelUpdatePatch,
    updatedBy: number,
  ): CITrainingLevelEntity {
    const next: CITrainingLevelProps = {
      ...this.props,
      ...patch,
      description:
        patch.description !== undefined
          ? patch.description?.trim() || null
          : this.props.description,
      updatedBy,
    };
    CITrainingLevelEntity.validate(next);
    return new CITrainingLevelEntity(next);
  }

  toProps(): CITrainingLevelProps {
    return { ...this.props };
  }

  private static validate(props: CITrainingLevelProps): void {
    if (props.durationInDays < 1) {
      throw new ErrorException(
        "BAD_REQUEST",
        "durationInDays must be at least 1",
      );
    }
    if (props.fee < 0) {
      throw new ErrorException("BAD_REQUEST", "fee cannot be negative");
    }
    if (props.theoryPassMark > props.theoryTotalMarks) {
      throw new ErrorException(
        "BAD_REQUEST",
        "theoryPassMark cannot exceed theoryTotalMarks",
      );
    }
    const hasPracticalConfig =
      props.practicalTotalMarks != null || props.practicalPassMark != null;
    if (props.practicalMarksRequired && props.practicalTotalMarks == null) {
      throw new ErrorException(
        "BAD_REQUEST",
        "practicalTotalMarks is required when practical marks are required",
      );
    }
    if (hasPracticalConfig) {
      if (
        props.practicalTotalMarks == null ||
        props.practicalPassMark == null
      ) {
        throw new ErrorException(
          "BAD_REQUEST",
          "Both practicalTotalMarks and practicalPassMark are required together",
        );
      }
      if (props.practicalPassMark > props.practicalTotalMarks) {
        throw new ErrorException(
          "BAD_REQUEST",
          "practicalPassMark cannot exceed practicalTotalMarks",
        );
      }
    }
  }
}
