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
  NotNull,
  PrimaryKey,
  Table,
} from '@sequelize/core/decorators-legacy';
import { InventoryItem } from './inventory-item.model';
import { InventoryLocation } from './inventory-location.model';

@Table({ tableName: 'stock_movements', timestamps: true, updatedAt: false })
export class StockMovement extends Model<
  InferAttributes<StockMovement>,
  InferCreationAttributes<StockMovement>
> {
  @Attribute(DataTypes.INTEGER)
  @PrimaryKey
  @AutoIncrement
  declare id: number;

  @Attribute(DataTypes.INTEGER)
  @NotNull
  declare inventoryItemId: number;

  @Attribute(DataTypes.INTEGER)
  @NotNull
  declare locationId: number;

  @Attribute(DataTypes.STRING)
  @NotNull
  declare reason: string;

  @Attribute(DataTypes.INTEGER)
  @NotNull
  declare quantityDelta: number;

  @Attribute(DataTypes.INTEGER)
  @NotNull
  declare onHandAfter: number;

  @Attribute(DataTypes.INTEGER)
  @NotNull
  declare reservedAfter: number;

  @Attribute(DataTypes.STRING)
  declare referenceType: string | null;

  @Attribute(DataTypes.STRING)
  declare referenceId: string | null;

  @Attribute(DataTypes.JSONB)
  declare metadata: Record<string, unknown> | null;

  @Attribute(DataTypes.DATE)
  declare createdAt: Date;

  @BelongsTo(() => InventoryItem, { foreignKey: 'inventoryItemId' })
  declare inventoryItem?: NonAttribute<InventoryItem | null>;

  @BelongsTo(() => InventoryLocation, { foreignKey: 'locationId' })
  declare location?: NonAttribute<InventoryLocation | null>;
}
