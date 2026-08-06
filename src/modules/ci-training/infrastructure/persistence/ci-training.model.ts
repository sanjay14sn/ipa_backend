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
  HasMany,
  NotNull,
  PrimaryKey,
  Table,
} from "@sequelize/core/decorators-legacy";
import type { CourseInstructor } from "@course-instructor/infrastructure/persistence/course-instructor.model";
import type { CITrainingLevel } from "@academic-catalog/infrastructure/persistence/ci-training-level.model";
import { CITrainingAssignment } from "./ci-training-assignment.model";

@Table({ tableName: "ci_training", timestamps: true })
export class CITraining extends Model<
  InferAttributes<CITraining>,
  InferCreationAttributes<CITraining>
> {
  @Attribute(DataTypes.INTEGER)
  @PrimaryKey
  @AutoIncrement
  declare id: number;

  @Attribute(DataTypes.INTEGER)
  @NotNull
  declare instructorId: number;

  @Attribute(DataTypes.INTEGER)
  @NotNull
  declare trainingLevelId: number;

  @Attribute(DataTypes.DATEONLY)
  declare dateOfTraining: string | null;

  @Attribute(DataTypes.INTEGER)
  @NotNull
  declare displayOrder: number;

  @Attribute(DataTypes.DECIMAL(10, 2))
  @Default(0)
  declare amount: number;

  @Attribute(DataTypes.BOOLEAN)
  @Default(false)
  declare paid: boolean;

  @Attribute(DataTypes.BOOLEAN)
  @Default(false)
  declare isActive: boolean;

  @Attribute(DataTypes.BOOLEAN)
  @Default(false)
  declare isCompleted: boolean;

  @Attribute(DataTypes.BOOLEAN)
  @Default(false)
  declare materialsOrdered: boolean;

  @Attribute(DataTypes.DECIMAL(5, 2))
  declare marks: number | null;

  @Attribute(DataTypes.TEXT)
  declare additionalDetails: string | null;

  @BelongsTo((s) => s.models.getOrThrow<CourseInstructor>("CourseInstructor"), { foreignKey: "instructorId" })
  declare instructor?: NonAttribute<CourseInstructor | null>;

  @BelongsTo((s) => s.models.getOrThrow<CITrainingLevel>("CITrainingLevel"), { foreignKey: "trainingLevelId" })
  declare trainingLevel?: NonAttribute<CITrainingLevel | null>;

  @HasMany(() => CITrainingAssignment, { foreignKey: "trainingId" })
  declare assignments?: NonAttribute<CITrainingAssignment[]>;
}
