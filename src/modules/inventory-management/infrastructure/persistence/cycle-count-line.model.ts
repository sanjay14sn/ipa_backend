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
import { CycleCountSession } from './cycle-count-session.model';
import { InventoryItem } from './inventory-item.model';
import { InventoryLocation } from './inventory-location.model';

@Table({ tableName: 'cycle_count_lines', timestamps: true })
export class CycleCountLine extends Model<
  InferAttributes<CycleCountLine>,
  InferCreationAttributes<CycleCountLine>
> {
  @Attribute(DataTypes.INTEGER)
  @PrimaryKey
  @AutoIncrement
  declare id: number;

  @Attribute(DataTypes.INTEGER)
  @NotNull
  declare cycleCountSessionId: number;

  @Attribute(DataTypes.INTEGER)
  @NotNull
  declare inventoryItemId: number;

  @Attribute(DataTypes.INTEGER)
  @NotNull
  declare locationId: number;

  @Attribute(DataTypes.INTEGER)
  @NotNull
  declare expectedQty: number;

  @Attribute(DataTypes.INTEGER)
  @NotNull
  declare countedQty: number;

  @BelongsTo(() => CycleCountSession, { foreignKey: 'cycleCountSessionId' })
  declare session?: NonAttribute<CycleCountSession | null>;

  @BelongsTo(() => InventoryItem, { foreignKey: 'inventoryItemId' })
  declare inventoryItem?: NonAttribute<InventoryItem | null>;

  @BelongsTo(() => InventoryLocation, { foreignKey: 'locationId' })
  declare location?: NonAttribute<InventoryLocation | null>;
}
