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
} from '@sequelize/core/decorators-legacy';
import { CycleCountLine } from './cycle-count-line.model';

@Table({ tableName: 'cycle_count_sessions', timestamps: true })
export class CycleCountSession extends Model<
  InferAttributes<CycleCountSession>,
  InferCreationAttributes<CycleCountSession>
> {
  @Attribute(DataTypes.INTEGER)
  @PrimaryKey
  @AutoIncrement
  declare id: number;

  @Attribute(DataTypes.STRING)
  @NotNull
  declare reference: string;

  @Attribute(DataTypes.STRING)
  @Default('draft')
  declare status: string;

  @Attribute(DataTypes.DATE)
  declare scheduledAt: Date | null;

  @HasMany(() => CycleCountLine, { foreignKey: 'cycleCountSessionId' })
  declare lines?: NonAttribute<CycleCountLine[]>;
}
