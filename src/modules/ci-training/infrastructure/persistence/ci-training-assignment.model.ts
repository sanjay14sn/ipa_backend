import {
  Model,
  InferAttributes,
  InferCreationAttributes,
  DataTypes,
} from "@sequelize/core";
import type { NonAttribute } from "@sequelize/core";
import {
  Attribute,
  AutoIncrement,
  BelongsTo,
  NotNull,
  PrimaryKey,
  Table,
} from "@sequelize/core/decorators-legacy";
import type { CourseInstructor } from "@course-instructor/infrastructure/persistence/course-instructor.model";
import { CITraining } from "./ci-training.model";
import { CITrainingSession } from "./ci-training-session.model";

@Table({
  tableName: "ci_training_assignments",
  timestamps: true,
  indexes: [
    {
      name: "idx_ci_training_assignments_instructor_level_status",
      fields: ["instructorId", "trainingLevelId", "status"],
    },
  ],
})
export class CITrainingAssignment extends Model<
  InferAttributes<CITrainingAssignment>,
  InferCreationAttributes<CITrainingAssignment>
> {
  @Attribute(DataTypes.INTEGER)
  @PrimaryKey
  @AutoIncrement
  declare id: number;

  @Attribute(DataTypes.INTEGER)
  @NotNull
  declare trainingId: number;

  @Attribute(DataTypes.INTEGER)
  declare sessionId: number | null;

  @Attribute(DataTypes.INTEGER)
  @NotNull
  declare instructorId: number;

  @Attribute(DataTypes.INTEGER)
  @NotNull
  declare trainingLevelId: number;

  @Attribute(DataTypes.STRING)
  @NotNull
  declare region: string;

  @Attribute(DataTypes.STRING)
  @NotNull
  declare status: "WAITING" | "ASSIGNED" | "COMPLETED" | "FAILED" | "CANCELLED";

  @Attribute(DataTypes.DECIMAL(6, 2))
  declare theoryMarks: number | null;

  @Attribute(DataTypes.DECIMAL(6, 2))
  declare practicalMarks: number | null;

  @Attribute(DataTypes.BOOLEAN)
  declare passed: boolean | null;

  @Attribute(DataTypes.DATE)
  declare assignedAt: Date | null;

  @Attribute(DataTypes.DATE)
  declare attemptedAt: Date | null;

  @Attribute(DataTypes.DATE)
  declare completedAt: Date | null;

  @Attribute(DataTypes.TEXT)
  declare notes: string | null;

  @Attribute(DataTypes.INTEGER)
  declare createdBy: number | null;

  @Attribute(DataTypes.INTEGER)
  declare updatedBy: number | null;

  @BelongsTo(() => CITraining, { foreignKey: "trainingId" })
  declare training?: NonAttribute<CITraining | null>;

  @BelongsTo(() => CITrainingSession, { foreignKey: "sessionId" })
  declare session?: NonAttribute<CITrainingSession | null>;

  @BelongsTo((s) => s.models.getOrThrow<CourseInstructor>("CourseInstructor"), { foreignKey: "instructorId" })
  declare instructor?: NonAttribute<CourseInstructor | null>;
}
