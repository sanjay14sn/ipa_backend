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

/**
 * Immutable stock movement ledger — one row per business movement. Reference
 * ids (`orderId`, `shipmentId`, `purchaseReceiptId`, `stockAdjustmentId`,
 * `actorAdminId`) are cross-context and carry no FK/relation by design.
 */
@Table({ tableName: "stock_movements", timestamps: true })
export class StockMovement extends Model<
  InferAttributes<StockMovement>,
  InferCreationAttributes<StockMovement>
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

  @Attribute(DataTypes.STRING(40))
  @NotNull
  declare movementType: string;

  @Attribute(DataTypes.STRING(10))
  @NotNull
  declare bucket: string;

  @Attribute(DataTypes.INTEGER)
  @NotNull
  declare deltaQty: number;

  @Attribute(DataTypes.INTEGER)
  declare onHandAfter: number | null;

  @Attribute(DataTypes.INTEGER)
  declare orderId: number | null;

  @Attribute(DataTypes.INTEGER)
  declare shipmentId: number | null;

  @Attribute(DataTypes.INTEGER)
  declare purchaseReceiptId: number | null;

  @Attribute(DataTypes.INTEGER)
  declare stockAdjustmentId: number | null;

  @Attribute(DataTypes.INTEGER)
  declare actorAdminId: number | null;

  @Attribute(DataTypes.STRING(500))
  declare note: string | null;

  @Attribute(DataTypes.BOOLEAN)
  @NotNull
  @Default(false)
  declare backfilled: boolean;

  @Attribute(DataTypes.DATE)
  @NotNull
  @Default(DataTypes.NOW)
  declare occurredAt: Date;

  @BelongsTo(() => InventoryItem, { foreignKey: "inventoryItemId" })
  declare inventoryItem?: NonAttribute<InventoryItem | null>;

  @BelongsTo(() => InventoryLocation, { foreignKey: "locationId" })
  declare location?: NonAttribute<InventoryLocation | null>;
}
