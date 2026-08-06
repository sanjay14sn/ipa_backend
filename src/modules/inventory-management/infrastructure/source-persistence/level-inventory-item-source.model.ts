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
  Table,
  BelongsTo,
  AllowNull,
} from "@sequelize/core/decorators-legacy";
import type { Level } from "../../../academic-catalog/infrastructure/persistence/level.model";
import { InventorySourceRecord } from "./inventory-source.model";

@Table({
  tableName: "level_inventory_items",
  timestamps: true,
  indexes: [
    {
      unique: true,
      fields: ["levelId", "inventoryId"],
      name: "level_inventory_items_level_id_inventory_id_unique",
    },
    {
      fields: ["levelId"],
      name: "level_inventory_items_level_id",
    },
    {
      fields: ["inventoryId"],
      name: "level_inventory_items_inventory_id",
    },
  ],
})
export class LevelInventoryItemSourceRecord extends Model<
  InferAttributes<LevelInventoryItemSourceRecord>,
  InferCreationAttributes<LevelInventoryItemSourceRecord>
> {
  @Attribute(DataTypes.INTEGER)
  @PrimaryKey
  @AutoIncrement
  declare id: number;

  @Attribute(DataTypes.INTEGER)
  @NotNull
  declare levelId: number;

  @BelongsTo((s) => s.models.getOrThrow<Level>("Level"), {
    foreignKey: {
      name: "levelId",
      onDelete: "CASCADE",
      onUpdate: "CASCADE",
    },
  })
  declare level?: NonAttribute<Level | null>;

  @Attribute(DataTypes.INTEGER)
  @NotNull
  declare inventoryId: number;

  @BelongsTo(() => InventorySourceRecord, {
    foreignKey: {
      name: "inventoryId",
      onDelete: "CASCADE",
      onUpdate: "CASCADE",
    },
  })
  declare inventory?: NonAttribute<InventorySourceRecord | null>;

  @Attribute(DataTypes.INTEGER)
  @AllowNull(true)
  declare defaultQuantity: number | null;
}
