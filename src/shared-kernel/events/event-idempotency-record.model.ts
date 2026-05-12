import {
  DataTypes,
  InferAttributes,
  InferCreationAttributes,
  Model,
} from '@sequelize/core';
import {
  Attribute,
  AutoIncrement,
  Default,
  NotNull,
  PrimaryKey,
  Table,
} from '@sequelize/core/decorators-legacy';

@Table({
  tableName: 'event_idempotency_records',
  timestamps: false,
  indexes: [{ unique: true, fields: ['eventType', 'aggregateId'] }],
})
export class EventIdempotencyRecord extends Model<
  InferAttributes<EventIdempotencyRecord>,
  InferCreationAttributes<EventIdempotencyRecord>
> {
  @Attribute(DataTypes.INTEGER)
  @PrimaryKey
  @AutoIncrement
  declare id: number;

  @Attribute(DataTypes.STRING)
  @NotNull
  declare eventType: string;

  @Attribute(DataTypes.STRING)
  @NotNull
  declare aggregateId: string;

  @Attribute(DataTypes.DATE)
  @NotNull
  @Default(DataTypes.NOW)
  declare processedAt: Date;
}
