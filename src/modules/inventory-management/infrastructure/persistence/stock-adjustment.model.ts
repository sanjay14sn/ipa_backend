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
import { InventoryItem } from "./inventory-item.model";
import { InventoryLocation } from "./inventory-location.model";

@Table({ tableName: "stock_adjustments", timestamps: true })
export class StockAdjustment extends Model<
  InferAttributes<StockAdjustment>,
  InferCreationAttributes<StockAdjustment>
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
  @NotNull
  declare deltaQty: number;

  @Attribute(DataTypes.STRING(40))
  @NotNull
  declare reasonType: string;

  /** Optional free-text details; required (by the domain) when reasonType is OTHER. */
  @Attribute(DataTypes.STRING(500))
  declare reason: string | null;

  @Attribute(DataTypes.DECIMAL(10, 2))
  declare unitCost: number | null;

  @Attribute(DataTypes.INTEGER)
  @NotNull
  declare adjustedBy: number;

  @BelongsTo(() => InventoryItem, { foreignKey: "inventoryItemId" })
  declare inventoryItem?: NonAttribute<InventoryItem | null>;

  @BelongsTo(() => InventoryLocation, { foreignKey: "locationId" })
  declare location?: NonAttribute<InventoryLocation | null>;
}
