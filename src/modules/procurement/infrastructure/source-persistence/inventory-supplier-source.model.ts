import {
  Model,
  InferAttributes,
  InferCreationAttributes,
  DataTypes,
  NonAttribute,
} from '@sequelize/core';
import {
  Attribute,
  PrimaryKey,
  AutoIncrement,
  NotNull,
  Table,
  Default,
  BelongsTo,
} from '@sequelize/core/decorators-legacy';
import { InventorySourceRecord } from '@inventory-management/infrastructure/source-persistence/inventory-source.model';
import { ProcurementSupplier } from '../persistence/supplier.model';

@Table({ tableName: 'inventory_supplier', timestamps: true })
export class InventorySupplierSourceRecord extends Model<
  InferAttributes<InventorySupplierSourceRecord>,
  InferCreationAttributes<InventorySupplierSourceRecord>
> {
  @Attribute(DataTypes.INTEGER)
  @PrimaryKey
  @AutoIncrement
  declare id: number;

  @Attribute(DataTypes.INTEGER)
  @NotNull
  declare inventoryId: number;

  @Attribute(DataTypes.INTEGER)
  @NotNull
  declare supplierId: number;

  @BelongsTo(() => InventorySourceRecord, { foreignKey: 'inventoryId' })
  declare inventory?: NonAttribute<InventorySourceRecord | null>;

  @BelongsTo(() => ProcurementSupplier, {
    foreignKey: {
      name: 'supplierId',
      onDelete: 'CASCADE',
      onUpdate: 'CASCADE',
    },
  })
  declare supplier?: NonAttribute<ProcurementSupplier | null>;

  @Attribute(DataTypes.DECIMAL(10, 2))
  @NotNull
  declare costPrice: number;

  @Attribute(DataTypes.BOOLEAN)
  @Default(false)
  declare isPrimary: boolean;
}
