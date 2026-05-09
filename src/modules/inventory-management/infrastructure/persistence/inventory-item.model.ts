import {
  DataTypes,
  InferAttributes,
  InferCreationAttributes,
  Model,
  NonAttribute,
} from '@sequelize/core';
import {
  Attribute,
  AutoIncrement,
  BelongsTo,
  Default,
  HasMany,
  NotNull,
  PrimaryKey,
  Table,
  Unique,
} from '@sequelize/core/decorators-legacy';
import {
  InventoryLifecycleStatus,
  InventoryType,
} from '@shared/enums/domain.enums';
import { InventoryCategoryRecord } from './inventory-category.model';
import { InventoryBalance } from './inventory-balance.model';
import { InventoryReservation } from './inventory-reservation.model';
import { StockMovement } from './stock-movement.model';
import { InventoryLevelTemplate } from './inventory-level-template.model';
import { ProgramKit } from './program-kit.model';
import { SupplierItemTerm } from '@procurement/infrastructure/persistence/supplier-item-term.model';
import { PurchaseOrderLine } from '@procurement/infrastructure/persistence/purchase-order-line.model';
import { PurchaseReceiptLine } from '@procurement/infrastructure/persistence/purchase-receipt-line.model';
import { OrderLineRecord } from '@order-management/infrastructure/persistence/order-line.model';

@Table({ tableName: 'inventory_items', timestamps: true })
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

  @Attribute(DataTypes.INTEGER)
  declare categoryId: number | null;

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

  @BelongsTo(() => InventoryCategoryRecord, { foreignKey: 'categoryId' })
  declare category?: NonAttribute<InventoryCategoryRecord | null>;

  @HasMany(() => InventoryBalance, { foreignKey: 'inventoryItemId' })
  declare balances?: NonAttribute<InventoryBalance[]>;

  @HasMany(() => InventoryReservation, { foreignKey: 'inventoryItemId' })
  declare reservations?: NonAttribute<InventoryReservation[]>;

  @HasMany(() => StockMovement, { foreignKey: 'inventoryItemId' })
  declare stockMovements?: NonAttribute<StockMovement[]>;

  @HasMany(() => InventoryLevelTemplate, { foreignKey: 'inventoryItemId' })
  declare levelTemplates?: NonAttribute<InventoryLevelTemplate[]>;

  @HasMany(() => ProgramKit, {
    foreignKey: {
      name: 'inventoryItemId',
      onDelete: 'CASCADE',
      onUpdate: 'CASCADE',
    },
  })
  declare programKits?: NonAttribute<ProgramKit[]>;

  @HasMany(() => SupplierItemTerm, { foreignKey: 'inventoryItemId' })
  declare supplierTerms?: NonAttribute<SupplierItemTerm[]>;

  @HasMany(() => PurchaseOrderLine, { foreignKey: 'inventoryItemId' })
  declare purchaseOrderLines?: NonAttribute<PurchaseOrderLine[]>;

  @HasMany(() => PurchaseReceiptLine, { foreignKey: 'inventoryItemId' })
  declare purchaseReceiptLines?: NonAttribute<PurchaseReceiptLine[]>;

  @HasMany(() => OrderLineRecord, { foreignKey: 'inventoryItemId' })
  declare orderLines?: NonAttribute<OrderLineRecord[]>;
}
