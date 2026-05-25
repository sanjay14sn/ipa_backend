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
  Default,
  NotNull,
  PrimaryKey,
  Table,
} from "@sequelize/core/decorators-legacy";
import { InventoryItem } from "./inventory-item.model";
import { InventoryLocation } from "./inventory-location.model";

@Table({ tableName: "inventory_balances", timestamps: true })
export class InventoryBalance extends Model<
  InferAttributes<InventoryBalance>,
  InferCreationAttributes<InventoryBalance>
> {
  @Attribute(DataTypes.INTEGER)
  @PrimaryKey
  @AutoIncrement
  declare id: number;

  @Attribute(DataTypes.INTEGER)
  @NotNull
  declare inventoryItemId: number;

  @Attribute(DataTypes.INTEGER)
  @NotNull
  declare locationId: number;

  @Attribute(DataTypes.INTEGER)
  @Default(0)
  declare onHandQty: number;

  @Attribute(DataTypes.INTEGER)
  @Default(0)
  declare reservedQty: number;

  @Attribute(DataTypes.INTEGER)
  @Default(0)
  declare onOrderQty: number;

  @Attribute(DataTypes.DECIMAL(10, 2))
  @Default(0)
  declare weightedAverageCost: number;

  @BelongsTo(() => InventoryItem, { foreignKey: "inventoryItemId" })
  declare inventoryItem?: NonAttribute<InventoryItem | null>;

  @BelongsTo(() => InventoryLocation, { foreignKey: "locationId" })
  declare location?: NonAttribute<InventoryLocation | null>;
}
