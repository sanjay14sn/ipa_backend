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
  Default,
  HasMany,
  NotNull,
  PrimaryKey,
  Table,
  Unique,
} from "@sequelize/core/decorators-legacy";
import {
  InventoryLifecycleStatus,
  InventoryType,
} from "@shared/enums/domain.enums";
import { InventoryBalance } from "./inventory-balance.model";
import { InventoryReservation } from "./inventory-reservation.model";
import { InventoryLevelTemplate } from "./inventory-level-template.model";
import { ProgramKit } from "./program-kit.model";
import type { SupplierItemTerm } from "@procurement/infrastructure/persistence/supplier-item-term.model";
import type { PurchaseOrderLine } from "@procurement/infrastructure/persistence/purchase-order-line.model";
import type { PurchaseReceiptLine } from "@procurement/infrastructure/persistence/purchase-receipt-line.model";
import type { OrderLineRecord } from "@order-management/infrastructure/persistence/order-line.model";

@Table({ tableName: "inventory_items", timestamps: true })
export class InventoryItem extends Model<
  InferAttributes<InventoryItem>,
  InferCreationAttributes<InventoryItem>
> {
  @Attribute(DataTypes.INTEGER)
  @PrimaryKey
  @AutoIncrement
  declare id: number;

  @Attribute(DataTypes.STRING)
  @Unique
  @NotNull
  declare sku: string;

  @Attribute(DataTypes.STRING)
  declare itemCode: string | null;

  @Attribute(DataTypes.STRING)
  declare isoCode: string | null;

  @Attribute(DataTypes.STRING)
  @NotNull
  declare name: string;

  @Attribute(DataTypes.TEXT)
  declare description: string | null;

  @Attribute(DataTypes.STRING)
  declare category: string | null;

  @Attribute(DataTypes.STRING)
  @Default(InventoryLifecycleStatus.ACTIVE)
  declare lifecycleStatus: InventoryLifecycleStatus;

  @Attribute(DataTypes.STRING)
  @Default(InventoryType.SALEABLE)
  declare inventoryType: InventoryType;

  @Attribute(DataTypes.STRING)
  declare unitOfMeasurement: string | null;

  @Attribute(DataTypes.INTEGER)
  @Default(0)
  declare reorderPoint: number;

  @Attribute(DataTypes.INTEGER)
  @Default(0)
  declare safetyStock: number;

  @Attribute(DataTypes.INTEGER)
  @Default(30)
  declare reorderCycleDays: number;

  @Attribute(DataTypes.BOOLEAN)
  @Default(true)
  declare isActive: boolean;

  @Attribute(DataTypes.DECIMAL(10, 2))
  @Default(0)
  declare unitPrice: number;

  @HasMany(() => InventoryBalance, { foreignKey: "inventoryItemId" })
  declare balances?: NonAttribute<InventoryBalance[]>;

  @HasMany(() => InventoryReservation, { foreignKey: "inventoryItemId" })
  declare reservations?: NonAttribute<InventoryReservation[]>;

  @HasMany(() => InventoryLevelTemplate, { foreignKey: "inventoryItemId" })
  declare levelTemplates?: NonAttribute<InventoryLevelTemplate[]>;

  @HasMany(() => ProgramKit, {
    foreignKey: {
      name: "inventoryItemId",
      onDelete: "CASCADE",
      onUpdate: "CASCADE",
    },
  })
  declare programKits?: NonAttribute<ProgramKit[]>;

  @HasMany((s) => s.models.getOrThrow<SupplierItemTerm>("SupplierItemTerm"), { foreignKey: "inventoryItemId" })
  declare supplierTerms?: NonAttribute<SupplierItemTerm[]>;

  @HasMany((s) => s.models.getOrThrow<PurchaseOrderLine>("PurchaseOrderLine"), { foreignKey: "inventoryItemId" })
  declare purchaseOrderLines?: NonAttribute<PurchaseOrderLine[]>;

  @HasMany((s) => s.models.getOrThrow<PurchaseReceiptLine>("PurchaseReceiptLine"), { foreignKey: "inventoryItemId" })
  declare purchaseReceiptLines?: NonAttribute<PurchaseReceiptLine[]>;

  @HasMany((s) => s.models.getOrThrow<OrderLineRecord>("OrderLineRecord"), { foreignKey: "inventoryItemId" })
  declare orderLines?: NonAttribute<OrderLineRecord[]>;
}
