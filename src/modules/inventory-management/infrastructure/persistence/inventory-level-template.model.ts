import {
  DataTypes,
  InferAttributes,
  InferCreationAttributes,
  Model,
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
import type { Level } from "@academic-catalog/infrastructure/persistence/level.model";
import { InventoryItem } from "./inventory-item.model";

@Table({ tableName: "inventory_level_templates", timestamps: true })
export class InventoryLevelTemplate extends Model<
  InferAttributes<InventoryLevelTemplate>,
  InferCreationAttributes<InventoryLevelTemplate>
> {
  @Attribute(DataTypes.INTEGER)
  @PrimaryKey
  @AutoIncrement
  declare id: number;

  @Attribute(DataTypes.INTEGER)
  @NotNull
  declare levelId: number;

  @Attribute(DataTypes.INTEGER)
  @NotNull
  declare inventoryItemId: number;

  @Attribute(DataTypes.INTEGER)
  @NotNull
  declare defaultQuantity: number;

  @BelongsTo((s) => s.models.getOrThrow<Level>("Level"), { foreignKey: "levelId" })
  declare level?: NonAttribute<Level | null>;

  @BelongsTo(() => InventoryItem, { foreignKey: "inventoryItemId" })
  declare inventoryItem?: NonAttribute<InventoryItem | null>;
}
