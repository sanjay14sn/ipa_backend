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
  Default,
  NotNull,
  PrimaryKey,
  Table,
} from "@sequelize/core/decorators-legacy";
import { LearningAssignment } from "./learning-assignment.model";

export type LearningAssignmentStudentStatus = "PENDING" | "COMPLETED";

@Table({ tableName: "learning_assignment_students", timestamps: true })
export class LearningAssignmentStudent extends Model<
  InferAttributes<LearningAssignmentStudent>,
  InferCreationAttributes<LearningAssignmentStudent>
> {
  @Attribute(DataTypes.INTEGER)
  @PrimaryKey
  @AutoIncrement
  declare id: number;

  @Attribute(DataTypes.INTEGER)
  @NotNull
  declare assignmentId: number;

  @Attribute(DataTypes.INTEGER)
  @NotNull
  declare studentId: number;

  @Attribute(DataTypes.STRING)
  @Default("PENDING")
  @NotNull
  declare status: LearningAssignmentStudentStatus;

  @Attribute(DataTypes.DATE)
  declare completedAt: Date | null;

  declare createdAt: Date;
  declare updatedAt: Date;

  @BelongsTo(() => LearningAssignment, { foreignKey: "assignmentId" })
  declare assignment?: NonAttribute<LearningAssignment | null>;
}
