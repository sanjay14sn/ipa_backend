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
  HasMany,
  NotNull,
  PrimaryKey,
  Table,
} from "@sequelize/core/decorators-legacy";
import { PurchaseOrderStatus } from "@shared/enums/domain.enums";
import { ProcurementSupplier } from "./supplier.model";
import { PurchaseOrderLine } from "./purchase-order-line.model";
import { PurchaseReceipt } from "./purchase-receipt.model";

@Table({ tableName: "purchase_orders", timestamps: true })
export class PurchaseOrder extends Model<
  InferAttributes<PurchaseOrder>,
  InferCreationAttributes<PurchaseOrder>
> {
  @Attribute(DataTypes.INTEGER)
  @PrimaryKey
  @AutoIncrement
  declare id: number;

  @Attribute(DataTypes.INTEGER)
  @NotNull
  declare supplierId: number;

  @BelongsTo(() => ProcurementSupplier, { foreignKey: "supplierId" })
  declare supplier?: NonAttribute<ProcurementSupplier | null>;

  @Attribute(DataTypes.STRING)
  declare referenceNo: string | null;

  @Attribute(DataTypes.STRING)
  @Default(PurchaseOrderStatus.DRAFT)
  declare status: PurchaseOrderStatus;

  @Attribute(DataTypes.DECIMAL(10, 2))
  @Default(0)
  declare totalCost: number;

  @Attribute(DataTypes.DATEONLY)
  declare expectedDeliveryAt: string | null;

  @Attribute(DataTypes.TEXT)
  declare notes: string | null;

  @Attribute(DataTypes.INTEGER)
  declare createdBy: number | null;

  /**
   * Destination warehouse for this PO. Defaults to 1 (central / MAIN_WH) so HQ
   * and historical POs stay central; a regional admin's restock PO targets
   * their own warehouse so the receipt credits the right location.
   */
  @Attribute(DataTypes.INTEGER)
  @NotNull
  @Default(1)
  declare locationId: number;

  @HasMany(() => PurchaseOrderLine, { foreignKey: "purchaseOrderId" })
  declare lines?: NonAttribute<PurchaseOrderLine[]>;

  @HasMany(() => PurchaseReceipt, { foreignKey: "purchaseOrderId" })
  declare receipts?: NonAttribute<PurchaseReceipt[]>;
}
