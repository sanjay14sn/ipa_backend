import {
  Model,
  InferAttributes,
  InferCreationAttributes,
  DataTypes,
} from "@sequelize/core";
import type { NonAttribute } from "@sequelize/core";
import {
  Attribute,
  BelongsTo,
  HasMany,
  PrimaryKey,
  AutoIncrement,
  NotNull,
  Table,
  Default,
} from "@sequelize/core/decorators-legacy";
import { Program } from "./program.model";
import { Stream } from "./stream.model";
import type { Student } from "@students/infrastructure/persistence/student.model";
import type { InventoryLevelTemplate } from "@inventory-management/infrastructure/persistence/inventory-level-template.model";
import type { LevelInventoryItemSourceRecord } from "@inventory-management/infrastructure/source-persistence/level-inventory-item-source.model";
import { CITrainingLevel } from "./ci-training-level.model";

@Table({
  tableName: "levels",
  timestamps: true,
  indexes: [{ unique: true, fields: ["streamId", "displayOrder"] }],
})
export class Level extends Model<
  InferAttributes<Level>,
  InferCreationAttributes<Level>
> {
  @Attribute(DataTypes.INTEGER)
  @PrimaryKey
  @AutoIncrement
  declare id: number;

  @Attribute(DataTypes.INTEGER)
  @NotNull
  declare streamId: number;

  @Attribute(DataTypes.INTEGER)
  @NotNull
  declare programId: number;

  @Attribute(DataTypes.STRING)
  @NotNull
  declare name: string;

  @Attribute(DataTypes.STRING)
  @NotNull
  declare code: string;

  @Attribute(DataTypes.INTEGER)
  @NotNull
  declare totalMarks: number;

  @Attribute(DataTypes.INTEGER)
  @NotNull
  declare passMark: number;

  @Attribute(DataTypes.INTEGER)
  @NotNull
  declare displayOrder: number;

  @Attribute(DataTypes.INTEGER)
  declare ciTrainingLevelId: number | null;

  /**
   * Self-FK to the level a student progresses to after completing this one.
   * Within a stream this is the next-higher-displayOrder level (auto-
   * maintained by `LevelService.recomputeSameStreamChain`). For the LAST
   * level of a stream it may point cross-stream (a stream transition) or
   * be null (terminal level, no next).
   */
  @Attribute(DataTypes.INTEGER)
  declare nextLevelId: number | null;

  @Attribute(DataTypes.INTEGER)
  @Default(3)
  declare durationInMonths: number;

  @Attribute(DataTypes.BOOLEAN)
  @Default(true)
  declare isActive: boolean;

  @Attribute(DataTypes.INTEGER)
  declare createdBy: number;

  @Attribute(DataTypes.INTEGER)
  declare updatedBy: number;

  @BelongsTo(() => Stream, { foreignKey: "streamId" })
  declare stream?: NonAttribute<Stream | null>;

  @BelongsTo(() => Program, { foreignKey: "programId" })
  declare program?: NonAttribute<Program | null>;

  @BelongsTo(() => CITrainingLevel, { foreignKey: "ciTrainingLevelId" })
  declare ciTrainingLevel?: NonAttribute<CITrainingLevel | null>;

  @HasMany((s) => s.models.getOrThrow<Student>("Student"), { foreignKey: "levelId" })
  declare students?: NonAttribute<Student[]>;

  @HasMany((s) => s.models.getOrThrow<InventoryLevelTemplate>("InventoryLevelTemplate"), { foreignKey: "levelId" })
  declare inventoryTemplates?: NonAttribute<InventoryLevelTemplate[]>;

  @HasMany((s) => s.models.getOrThrow<LevelInventoryItemSourceRecord>("LevelInventoryItemSourceRecord"), {
    foreignKey: {
      name: "levelId",
      onDelete: "CASCADE",
      onUpdate: "CASCADE",
    },
  })
  declare sourceItems?: NonAttribute<LevelInventoryItemSourceRecord[]>;
}
