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
  HasMany,
  NotNull,
  PrimaryKey,
  Table,
} from "@sequelize/core/decorators-legacy";
import { PurchaseOrder } from "./purchase-order.model";
import { ProcurementSupplier } from "./supplier.model";
import { PurchaseReceiptLine } from "./purchase-receipt-line.model";

@Table({ tableName: "purchase_receipts", timestamps: true })
export class PurchaseReceipt extends Model<
  InferAttributes<PurchaseReceipt>,
  InferCreationAttributes<PurchaseReceipt>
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
  declare supplierId: number;

  @Attribute(DataTypes.INTEGER)
  @NotNull
  declare receivedBy: number;

  @BelongsTo(() => PurchaseOrder, { foreignKey: "purchaseOrderId" })
  declare purchaseOrder?: NonAttribute<PurchaseOrder | null>;

  @BelongsTo(() => ProcurementSupplier, { foreignKey: "supplierId" })
  declare supplier?: NonAttribute<ProcurementSupplier | null>;

  @HasMany(() => PurchaseReceiptLine, { foreignKey: "purchaseReceiptId" })
  declare lines?: NonAttribute<PurchaseReceiptLine[]>;
}
