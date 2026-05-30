import {
  CreationOptional,
  DataTypes,
  InferAttributes,
  InferCreationAttributes,
  Model,
} from "@sequelize/core";
import {
  Attribute,
  Default,
  NotNull,
  PrimaryKey,
  Table,
} from "@sequelize/core/decorators-legacy";

@Table({ tableName: "counters", timestamps: false })
export class Counter extends Model<
  InferAttributes<Counter>,
  InferCreationAttributes<Counter>
> {
  @Attribute(DataTypes.STRING)
  @PrimaryKey
  @NotNull
  declare scope: string;

  @Attribute(DataTypes.STRING)
  @PrimaryKey
  @NotNull
  declare key: string;

  @Attribute(DataTypes.INTEGER)
  @NotNull
  @Default(0)
  declare value: CreationOptional<number>;
}
