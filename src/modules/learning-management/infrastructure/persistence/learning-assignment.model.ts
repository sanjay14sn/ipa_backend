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
  Default,
  HasMany,
  NotNull,
  PrimaryKey,
  Table,
} from "@sequelize/core/decorators-legacy";
import { LearningAssignmentStudent } from "./learning-assignment-student.model";

export type LearningAssignmentTargetType = "INDIVIDUAL" | "BATCH";
export type LearningAssignmentPriority = "NORMAL" | "IMPORTANT";
export type LearningAssignmentStatus = "ACTIVE" | "CANCELLED" | "COMPLETED";

@Table({ tableName: "learning_assignments", timestamps: true })
export class LearningAssignment extends Model<
  InferAttributes<LearningAssignment>,
  InferCreationAttributes<LearningAssignment>
> {
  @Attribute(DataTypes.INTEGER)
  @PrimaryKey
  @AutoIncrement
  declare id: number;

  @Attribute(DataTypes.STRING)
  @NotNull
  declare franchiseId: string;

  @Attribute(DataTypes.INTEGER)
  @NotNull
  declare bookId: number;

  @Attribute(DataTypes.INTEGER)
  declare chapterId: number | null;

  @Attribute(DataTypes.INTEGER)
  @NotNull
  declare pageFrom: number;

  @Attribute(DataTypes.INTEGER)
  @NotNull
  declare pageTo: number;

  @Attribute(DataTypes.STRING)
  @NotNull
  declare targetType: LearningAssignmentTargetType;

  @Attribute(DataTypes.INTEGER)
  declare batchId: number | null;

  @Attribute(DataTypes.DATEONLY)
  @NotNull
  declare assignedDate: string;

  @Attribute(DataTypes.DATEONLY)
  @NotNull
  declare dueDate: string;

  @Attribute(DataTypes.TEXT)
  declare instructions: string | null;

  @Attribute(DataTypes.STRING)
  @Default("NORMAL")
  @NotNull
  declare priority: LearningAssignmentPriority;

  @Attribute(DataTypes.STRING)
  @Default("ACTIVE")
  @NotNull
  declare status: LearningAssignmentStatus;

  @Attribute(DataTypes.INTEGER)
  declare createdBy: number | null;

  @Attribute(DataTypes.INTEGER)
  declare updatedBy: number | null;

  declare createdAt: Date;
  declare updatedAt: Date;

  @HasMany(() => LearningAssignmentStudent, { foreignKey: "assignmentId" })
  declare studentRows?: NonAttribute<LearningAssignmentStudent[]>;
}
