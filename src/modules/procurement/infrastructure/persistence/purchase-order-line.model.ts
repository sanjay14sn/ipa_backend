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
import { PurchaseOrder } from "./purchase-order.model";
import type { InventoryItem } from "@inventory-management/infrastructure/persistence/inventory-item.model";

@Table({ tableName: "purchase_order_lines", timestamps: true })
export class PurchaseOrderLine extends Model<
  InferAttributes<PurchaseOrderLine>,
  InferCreationAttributes<PurchaseOrderLine>
> {
  @Attribute(DataTypes.INTEGER)
  @PrimaryKey
  @AutoIncrement
  declare id: number;

  @Attribute(DataTypes.INTEGER)
  @NotNull
  declare purchaseOrderId: number;

  @Attribute(DataTypes.INTEGER)
  @NotNull
  declare inventoryItemId: number;

  @Attribute(DataTypes.INTEGER)
  @NotNull
  declare orderedQty: number;

  @Attribute(DataTypes.INTEGER)
  @Default(0)
  declare receivedQty: number;

  @Attribute(DataTypes.DECIMAL(10, 2))
  @Default(0)
  declare unitCost: number;

  @BelongsTo(() => PurchaseOrder, { foreignKey: "purchaseOrderId" })
  declare purchaseOrder?: NonAttribute<PurchaseOrder | null>;

  @BelongsTo((s) => s.models.getOrThrow<InventoryItem>("InventoryItem"), { foreignKey: "inventoryItemId" })
  declare inventoryItem?: NonAttribute<InventoryItem | null>;
}
