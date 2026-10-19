import {
  Model,
  InferAttributes,
  InferCreationAttributes,
  DataTypes,
} from "@sequelize/core";
import {
  Attribute,
  AutoIncrement,
  Default,
  NotNull,
  PrimaryKey,
  Table,
  Unique,
} from "@sequelize/core/decorators-legacy";

@Table({ tableName: "device_push_tokens", timestamps: true })
export class DevicePushToken extends Model<
  InferAttributes<DevicePushToken>,
  InferCreationAttributes<DevicePushToken>
> {
  @Attribute(DataTypes.INTEGER)
  @PrimaryKey
  @AutoIncrement
  declare id: number;

  @Attribute(DataTypes.STRING(32))
  @NotNull
  declare recipientType: string;

  @Attribute(DataTypes.INTEGER)
  @NotNull
  declare recipientId: number;

  @Attribute(DataTypes.TEXT)
  @NotNull
  @Unique
  declare token: string;

  @Attribute(DataTypes.STRING(16))
  @NotNull
  @Default("android")
  declare platform: string;
}
