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
import { ProcurementSupplier } from "./supplier.model";
import type { InventoryItem } from "@inventory-management/infrastructure/persistence/inventory-item.model";

@Table({ tableName: "supplier_item_terms", timestamps: true })
export class SupplierItemTerm extends Model<
  InferAttributes<SupplierItemTerm>,
  InferCreationAttributes<SupplierItemTerm>
> {
  @Attribute(DataTypes.INTEGER)
  @PrimaryKey
  @AutoIncrement
  declare id: number;

  @Attribute(DataTypes.INTEGER)
  @NotNull
  declare supplierId: number;

  @Attribute(DataTypes.INTEGER)
  @NotNull
  declare inventoryItemId: number;

  @Attribute(DataTypes.STRING)
  declare supplierSku: string | null;

  @Attribute(DataTypes.BOOLEAN)
  @Default(false)
  declare isPreferred: boolean;

  @Attribute(DataTypes.DECIMAL(10, 2))
  @Default(0)
  declare currentUnitCost: number;

  @Attribute(DataTypes.INTEGER)
  @Default(0)
  declare leadTimeDays: number;

  @Attribute(DataTypes.INTEGER)
  @Default(0)
  declare moq: number;

  @Attribute(DataTypes.INTEGER)
  @Default(0)
  declare casePack: number;

  @Attribute(DataTypes.DATE)
  declare lastReceivedAt: Date | null;

  @BelongsTo(() => ProcurementSupplier, { foreignKey: "supplierId" })
  declare supplier?: NonAttribute<ProcurementSupplier | null>;

  @BelongsTo((s) => s.models.getOrThrow<InventoryItem>("InventoryItem"), { foreignKey: "inventoryItemId" })
  declare inventoryItem?: NonAttribute<InventoryItem | null>;
}
