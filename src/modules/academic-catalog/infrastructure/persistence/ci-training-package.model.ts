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
import { Program } from "./program.model";
import { CITrainingPackageLevel } from "./ci-training-package-level.model";

@Table({
  tableName: "ci_training_packages",
  timestamps: true,
  indexes: [
    {
      name: "uq_ci_training_packages_program_order",
      unique: true,
      fields: ["programId", "packageOrder"],
    },
    {
      name: "uq_ci_training_packages_program_code",
      unique: true,
      fields: ["programId", "code"],
    },
  ],
})
export class CITrainingPackage extends Model<
  InferAttributes<CITrainingPackage>,
  InferCreationAttributes<CITrainingPackage>
> {
  @Attribute(DataTypes.INTEGER)
  @PrimaryKey
  @AutoIncrement
  declare id: number;

  @Attribute(DataTypes.INTEGER)
  @NotNull
  declare programId: number;

  @Attribute(DataTypes.STRING)
  @NotNull
  declare name: string;

  @Attribute(DataTypes.STRING)
  @NotNull
  declare code: string;

  @Attribute(DataTypes.TEXT)
  declare description: string | null;

  @Attribute(DataTypes.INTEGER)
  @NotNull
  declare packageOrder: number;

  @Attribute(DataTypes.DECIMAL(10, 2))
  @Default(0)
  declare fee: number;

  @Attribute(DataTypes.BOOLEAN)
  @Default(true)
  declare isActive: boolean;

  @Attribute(DataTypes.INTEGER)
  declare createdBy: number | null;

  @Attribute(DataTypes.INTEGER)
  declare updatedBy: number | null;

  @BelongsTo(() => Program, { foreignKey: "programId" })
  declare program?: NonAttribute<Program | null>;

  @HasMany(() => CITrainingPackageLevel, { foreignKey: "packageId" })
  declare levels?: NonAttribute<CITrainingPackageLevel[]>;
}
