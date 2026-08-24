import {
  Model,
  InferAttributes,
  InferCreationAttributes,
  DataTypes,
} from "@sequelize/core";
import {
  Attribute,
  AutoIncrement,
  Default,
  NotNull,
  PrimaryKey,
  Table,
} from "@sequelize/core/decorators-legacy";

export interface PracticePaperAttemptAnswerRecord {
  qNo: number;
  value: number | null;
  correct?: boolean;
}

@Table({ tableName: "student_practice_paper_attempt_sections", timestamps: true })
export class StudentPracticePaperAttemptSection extends Model<
  InferAttributes<StudentPracticePaperAttemptSection>,
  InferCreationAttributes<StudentPracticePaperAttemptSection>
> {
  @Attribute(DataTypes.INTEGER)
  @PrimaryKey
  @AutoIncrement
  declare id: number;

  @Attribute(DataTypes.INTEGER)
  @NotNull
  declare attemptId: number;

  @Attribute(DataTypes.STRING)
  @NotNull
  declare sectionId: string;

  @Attribute(DataTypes.STRING)
  @NotNull
  declare sectionName: string;

  @Attribute(DataTypes.INTEGER)
  @Default(0)
  declare timeLimitSeconds: number;

  @Attribute(DataTypes.INTEGER)
  @Default(0)
  declare score: number;

  @Attribute(DataTypes.INTEGER)
  @Default(0)
  declare maxScore: number;

  @Attribute(DataTypes.JSONB)
  @Default([])
  declare answers: PracticePaperAttemptAnswerRecord[];

  @Attribute(DataTypes.DATE)
  @NotNull
  declare submittedAt: Date;

  declare createdAt: Date;
  declare updatedAt: Date;
}
