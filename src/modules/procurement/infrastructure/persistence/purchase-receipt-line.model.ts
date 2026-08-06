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
import { PurchaseReceipt } from "./purchase-receipt.model";
import type { InventoryItem } from "@inventory-management/infrastructure/persistence/inventory-item.model";

@Table({ tableName: "purchase_receipt_lines", timestamps: true })
export class PurchaseReceiptLine extends Model<
  InferAttributes<PurchaseReceiptLine>,
  InferCreationAttributes<PurchaseReceiptLine>
> {
  @Attribute(DataTypes.INTEGER)
  @PrimaryKey
  @AutoIncrement
  declare id: number;

  @Attribute(DataTypes.INTEGER)
  @NotNull
  declare purchaseReceiptId: number;

  @Attribute(DataTypes.INTEGER)
  @NotNull
  declare inventoryItemId: number;

  @Attribute(DataTypes.INTEGER)
  @Default(0)
  declare receivedQty: number;

  @Attribute(DataTypes.INTEGER)
  @Default(0)
  declare rejectedQty: number;

  @Attribute(DataTypes.DECIMAL(10, 2))
  @Default(0)
  declare unitCost: number;

  @BelongsTo(() => PurchaseReceipt, { foreignKey: "purchaseReceiptId" })
  declare purchaseReceipt?: NonAttribute<PurchaseReceipt | null>;

  @BelongsTo((s) => s.models.getOrThrow<InventoryItem>("InventoryItem"), { foreignKey: "inventoryItemId" })
  declare inventoryItem?: NonAttribute<InventoryItem | null>;
}
