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
import { InventoryItem } from './inventory-item.model';
import { InventorySourceRecord } from '../source-persistence/inventory-source.model';

@Table({ tableName: 'inventory_category', timestamps: true })
export class InventoryCategoryRecord extends Model<
  InferAttributes<InventoryCategoryRecord>,
  InferCreationAttributes<InventoryCategoryRecord>
> {
  @Attribute(DataTypes.INTEGER)
  @PrimaryKey
  @AutoIncrement
  declare id: number;

  @Attribute(DataTypes.STRING)
  @NotNull
  @Unique
  declare name: string;

  @Attribute(DataTypes.TEXT)
  declare description: string | null;

  @Attribute(DataTypes.BOOLEAN)
  @Default(true)
  declare isActive: boolean;

  @HasMany(() => InventoryItem, { foreignKey: 'categoryId' })
  declare items?: NonAttribute<InventoryItem[]>;

  @HasMany(() => InventorySourceRecord, {
    foreignKey: {
      name: 'categoryId',
      onDelete: 'RESTRICT',
      onUpdate: 'CASCADE',
    },
  })
  declare sourceItems?: NonAttribute<InventorySourceRecord[]>;
}
