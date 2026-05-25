import {
  Model,
  InferAttributes,
  InferCreationAttributes,
  DataTypes,
} from "@sequelize/core";
import {
  Attribute,
  PrimaryKey,
  AutoIncrement,
  NotNull,
  Table,
  Default,
} from "@sequelize/core/decorators-legacy";
import { NotificationRecipientType } from "@shared/enums/domain.enums";

@Table({ tableName: "notifications", timestamps: true, updatedAt: false })
export class Notification extends Model<
  InferAttributes<Notification>,
  InferCreationAttributes<Notification>
> {
  @Attribute(DataTypes.INTEGER)
  @PrimaryKey
  @AutoIncrement
  declare id: number;

  @Attribute(DataTypes.INTEGER)
  @NotNull
  declare recipientId: number;

  @Attribute(DataTypes.STRING)
  @NotNull
  declare recipientType: NotificationRecipientType;

  @Attribute(DataTypes.STRING)
  @NotNull
  declare type: string;

  @Attribute(DataTypes.STRING)
  @NotNull
  declare title: string;

  @Attribute(DataTypes.TEXT)
  @NotNull
  declare body: string;

  @Attribute(DataTypes.JSONB)
  declare metadata: Record<string, unknown> | null;

  @Attribute(DataTypes.BOOLEAN)
  @Default(false)
  declare isRead: boolean;

  @Attribute(DataTypes.DATE)
  declare readAt: Date | null;

  /** Set by Sequelize (`timestamps: true`, `updatedAt: false`). */
  @Attribute(DataTypes.DATE)
  declare createdAt: Date;
}
