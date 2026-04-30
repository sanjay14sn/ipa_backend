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
import { InventoryBalance } from './inventory-balance.model';
import { InventoryReservation } from './inventory-reservation.model';
import { StockMovement } from './stock-movement.model';
import { CycleCountLine } from './cycle-count-line.model';

@Table({ tableName: 'inventory_locations', timestamps: true })
export class InventoryLocation extends Model<
  InferAttributes<InventoryLocation>,
  InferCreationAttributes<InventoryLocation>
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
  declare gln: string | null;

  @Attribute(DataTypes.BOOLEAN)
  @Default(false)
  declare isDefault: boolean;

  @HasMany(() => InventoryBalance, { foreignKey: 'locationId' })
  declare balances?: NonAttribute<InventoryBalance[]>;

  @HasMany(() => InventoryReservation, { foreignKey: 'locationId' })
  declare reservations?: NonAttribute<InventoryReservation[]>;

  @HasMany(() => StockMovement, { foreignKey: 'locationId' })
  declare stockMovements?: NonAttribute<StockMovement[]>;

  @HasMany(() => CycleCountLine, { foreignKey: 'locationId' })
  declare cycleCountLines?: NonAttribute<CycleCountLine[]>;
}
