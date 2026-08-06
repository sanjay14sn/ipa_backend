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
import type { InventoryCITrainingLevelTemplate } from "@inventory-management/infrastructure/persistence/inventory-ci-training-level-template.model";
import { Level } from "./level.model";
@Table({
  tableName: "ci_training_levels",
  timestamps: true,
  indexes: [
    {
      name: "uq_ci_training_levels_program_code",
      unique: true,
      fields: ["programId", "code"],
    },
    {
      name: "uq_ci_training_levels_program_order",
      unique: true,
      fields: ["programId", "displayOrder"],
    },
  ],
})
export class CITrainingLevel extends Model<
  InferAttributes<CITrainingLevel>,
  InferCreationAttributes<CITrainingLevel>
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
  declare durationInDays: number;

  @Attribute(DataTypes.DECIMAL(10, 2))
  @Default(0)
  declare fee: number;

  @Attribute(DataTypes.INTEGER)
  @Default(100)
  declare theoryTotalMarks: number;

  @Attribute(DataTypes.INTEGER)
  @Default(40)
  declare theoryPassMark: number;

  @Attribute(DataTypes.INTEGER)
  declare practicalTotalMarks: number | null;

  @Attribute(DataTypes.INTEGER)
  declare practicalPassMark: number | null;

  @Attribute(DataTypes.BOOLEAN)
  @Default(false)
  declare practicalMarksRequired: boolean;

  @Attribute(DataTypes.INTEGER)
  @NotNull
  declare displayOrder: number;

  /**
   * Self-FK to the training level a CI progresses to after completing this one.
   * Auto-maintained by `CITrainingLevelService.recomputeProgramChain`: the
   * next-higher-displayOrder level within the same program; null for the last
   * level (terminal — CI levels have no cross-program transitions). Mirrors
   * `Level.nextLevelId` for student levels.
   */
  @Attribute(DataTypes.INTEGER)
  declare nextLevelId: number | null;

  @Attribute(DataTypes.BOOLEAN)
  @Default(true)
  declare isActive: boolean;

  @Attribute(DataTypes.INTEGER)
  declare createdBy: number;

  @Attribute(DataTypes.INTEGER)
  declare updatedBy: number;

  @BelongsTo(() => Program, { foreignKey: "programId" })
  declare program?: NonAttribute<Program | null>;

  @HasMany((s) => s.models.getOrThrow<InventoryCITrainingLevelTemplate>("InventoryCITrainingLevelTemplate"), {
    foreignKey: "ciTrainingLevelId",
  })
  declare inventoryTemplates?: NonAttribute<InventoryCITrainingLevelTemplate[]>;

  @HasMany(() => Level, {
    foreignKey: "ciTrainingLevelId",
  })
  declare levels?: NonAttribute<Level[]>;
}
