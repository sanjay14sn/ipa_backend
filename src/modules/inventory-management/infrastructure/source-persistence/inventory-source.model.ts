import {
  Model,
  InferAttributes,
  InferCreationAttributes,
  DataTypes,
} from "@sequelize/core";
import type { NonAttribute } from "@sequelize/core";
import {
  Attribute,
  PrimaryKey,
  AutoIncrement,
  NotNull,
  Unique,
  Table,
  Default,
  BelongsTo,
  HasMany,
} from "@sequelize/core/decorators-legacy";
import type { Level } from "@academic-catalog/infrastructure/persistence/level.model";
import type { Program } from "@academic-catalog/infrastructure/persistence/program.model";
import { LevelInventoryItemSourceRecord } from "./level-inventory-item-source.model";

@Table({ tableName: "inventory", timestamps: true })
export class InventorySourceRecord extends Model<
  InferAttributes<InventorySourceRecord>,
  InferCreationAttributes<InventorySourceRecord>
> {
  @Attribute(DataTypes.INTEGER)
  @PrimaryKey
  @AutoIncrement
  declare id: number;

  @Attribute(DataTypes.STRING)
  @NotNull
  declare name: string;

  @Attribute(DataTypes.STRING)
  @NotNull
  @Unique
  declare sku: string;

  @Attribute(DataTypes.TEXT)
  declare description: string | null;

  @Attribute(DataTypes.STRING)
  declare category: string | null;

  @Attribute(DataTypes.INTEGER)
  declare levelId: number | null;

  @Attribute(DataTypes.INTEGER)
  declare programId: number | null;

  @BelongsTo((s) => s.models.getOrThrow<Level>("Level"), { foreignKey: "levelId" })
  declare level?: NonAttribute<Level | null>;

  @BelongsTo((s) => s.models.getOrThrow<Program>("Program"), { foreignKey: "programId" })
  declare program?: NonAttribute<Program | null>;

  @Attribute(DataTypes.DECIMAL(10, 2))
  @NotNull
  declare unitPrice: number;

  @Attribute(DataTypes.INTEGER)
  @Default(0)
  declare stockQuantity: number;

  @Attribute(DataTypes.INTEGER)
  @Default(0)
  declare restockThreshold: number;

  @Attribute(DataTypes.BOOLEAN)
  @Default(true)
  declare isActive: boolean;

  @Attribute(DataTypes.INTEGER)
  declare createdBy: number | null;

  @Attribute(DataTypes.INTEGER)
  declare updatedBy: number | null;

  @HasMany(() => LevelInventoryItemSourceRecord, {
    foreignKey: {
      name: "inventoryId",
      onDelete: "CASCADE",
      onUpdate: "CASCADE",
    },
  })
  declare levelItems?: NonAttribute<LevelInventoryItemSourceRecord[]>;
}
