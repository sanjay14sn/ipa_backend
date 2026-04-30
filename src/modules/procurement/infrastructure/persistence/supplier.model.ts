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
  Default,
  HasMany,
  NotNull,
  PrimaryKey,
  Table,
  Unique,
} from '@sequelize/core/decorators-legacy';
import { SupplierItemTerm } from './supplier-item-term.model';
import { PurchaseOrder } from './purchase-order.model';
import { PurchaseReceipt } from './purchase-receipt.model';
import { InventorySupplierSourceRecord } from '../source-persistence/inventory-supplier-source.model';

@Table({ tableName: 'suppliers', timestamps: true })
export class ProcurementSupplier extends Model<
  InferAttributes<ProcurementSupplier>,
  InferCreationAttributes<ProcurementSupplier>
> {
  @Attribute(DataTypes.INTEGER)
  @PrimaryKey
  @AutoIncrement
  declare id: number;

  @Attribute(DataTypes.STRING)
  @Unique
  @NotNull
  declare code: string;

  @Attribute(DataTypes.STRING)
  @NotNull
  declare name: string;

  @Attribute(DataTypes.STRING)
  declare contactPerson: string | null;

  @Attribute(DataTypes.STRING)
  declare email: string | null;

  @Attribute(DataTypes.STRING)
  declare phone: string | null;

  @Attribute(DataTypes.STRING)
  declare address: string | null;

  @Attribute(DataTypes.STRING)
  declare city: string | null;

  @Attribute(DataTypes.STRING)
  declare state: string | null;

  @Attribute(DataTypes.STRING)
  declare gstin: string | null;

  @Attribute(DataTypes.BOOLEAN)
  @Default(true)
  declare isActive: boolean;

  @HasMany(() => SupplierItemTerm, { foreignKey: 'supplierId' })
  declare itemTerms?: NonAttribute<SupplierItemTerm[]>;

  @HasMany(() => PurchaseOrder, { foreignKey: 'supplierId' })
  declare purchaseOrders?: NonAttribute<PurchaseOrder[]>;

  @HasMany(() => PurchaseReceipt, { foreignKey: 'supplierId' })
  declare purchaseReceipts?: NonAttribute<PurchaseReceipt[]>;

  @HasMany(() => InventorySupplierSourceRecord, {
    foreignKey: {
      name: 'supplierId',
      onDelete: 'CASCADE',
      onUpdate: 'CASCADE',
    },
  })
  declare sourceInventoryItems?: NonAttribute<InventorySupplierSourceRecord[]>;
}
