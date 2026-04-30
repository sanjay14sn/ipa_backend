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
import { OutboxEventStatus } from '../enums/domain.enums';

@Table({ tableName: 'outbox_events', timestamps: true, updatedAt: false })
export class OutboxEvent extends Model<
  InferAttributes<OutboxEvent>,
  InferCreationAttributes<OutboxEvent>
> {
  @Attribute(DataTypes.INTEGER)
  @PrimaryKey
  @AutoIncrement
  declare id: number;

  @Attribute(DataTypes.STRING)
  @NotNull
  declare eventName: string;

  @Attribute(DataTypes.STRING)
  @NotNull
  declare aggregateName: string;

  @Attribute(DataTypes.STRING)
  @NotNull
  declare aggregateId: string;

  @Attribute(DataTypes.STRING)
  declare correlationId: string | null;

  @Attribute(DataTypes.JSONB)
  @NotNull
  declare payload: Record<string, unknown>;

  @Attribute(DataTypes.STRING)
  @Default(OutboxEventStatus.PENDING)
  declare status: OutboxEventStatus;

  @Attribute(DataTypes.TEXT)
  declare failureReason: string | null;

  @Attribute(DataTypes.DATE)
  @Default(DataTypes.NOW)
  declare occurredAt: Date;

  @Attribute(DataTypes.DATE)
  declare publishedAt: Date | null;

  @Attribute(DataTypes.DATE)
  declare createdAt: Date;
}
