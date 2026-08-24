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

export type PracticePaperAttemptStatus = "IN_PROGRESS" | "COMPLETED";

@Table({ tableName: "student_practice_paper_attempts", timestamps: true })
export class StudentPracticePaperAttempt extends Model<
  InferAttributes<StudentPracticePaperAttempt>,
  InferCreationAttributes<StudentPracticePaperAttempt>
> {
  @Attribute(DataTypes.INTEGER)
  @PrimaryKey
  @AutoIncrement
  declare id: number;

  @Attribute(DataTypes.INTEGER)
  @NotNull
  declare studentId: number;

  @Attribute(DataTypes.INTEGER)
  @NotNull
  declare mappingId: number;

  @Attribute(DataTypes.STRING)
  @NotNull
  declare questionPaperId: string;

  @Attribute(DataTypes.STRING)
  @NotNull
  declare questionPaperName: string;

  @Attribute(DataTypes.STRING)
  @Default("IN_PROGRESS")
  declare status: PracticePaperAttemptStatus;

  @Attribute(DataTypes.DATE)
  @NotNull
  declare startedAt: Date;

  @Attribute(DataTypes.DATE)
  declare completedAt: Date | null;

  @Attribute(DataTypes.INTEGER)
  @Default(0)
  declare totalScore: number;

  @Attribute(DataTypes.INTEGER)
  @Default(0)
  declare maxScore: number;

  declare createdAt: Date;
  declare updatedAt: Date;
}
