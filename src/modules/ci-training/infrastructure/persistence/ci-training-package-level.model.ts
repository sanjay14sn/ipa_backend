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
import { CITrainingLevel } from "@academic-catalog/infrastructure/persistence/ci-training-level.model";
import { CITrainingPackageAssignment } from "./ci-training-package-assignment.model";

@Table({
  tableName: "ci_training_package_levels",
  timestamps: true,
  indexes: [
    {
      name: "uq_ci_training_package_levels_package_level",
      unique: true,
      fields: ["packageId", "trainingLevelId"],
    },
    {
      name: "uq_ci_training_package_levels_package_order",
      unique: true,
      fields: ["packageId", "displayOrder"],
    },
  ],
})
export class CITrainingPackageLevel extends Model<
  InferAttributes<CITrainingPackageLevel>,
  InferCreationAttributes<CITrainingPackageLevel>
> {
  @Attribute(DataTypes.INTEGER)
  @PrimaryKey
  @AutoIncrement
  declare id: number;

  @Attribute(DataTypes.INTEGER)
  @NotNull
  declare packageId: number;

  @Attribute(DataTypes.INTEGER)
  @NotNull
  declare trainingLevelId: number;

  @Attribute(DataTypes.INTEGER)
  @NotNull
  declare displayOrder: number;

  @BelongsTo(() => CITrainingPackageAssignment, { foreignKey: "packageId" })
  declare package?: NonAttribute<CITrainingPackageAssignment | null>;

  @BelongsTo(() => CITrainingLevel, { foreignKey: "trainingLevelId" })
  declare trainingLevel?: NonAttribute<CITrainingLevel | null>;
}
