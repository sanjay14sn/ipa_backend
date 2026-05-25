import {
  Model,
  InferAttributes,
  InferCreationAttributes,
  DataTypes,
} from "@sequelize/core";
import type { NonAttribute } from "@sequelize/core";
import {
  Attribute,
  BelongsTo,
  PrimaryKey,
  AutoIncrement,
  NotNull,
  Table,
} from "@sequelize/core/decorators-legacy";
import { Program } from "./program.model";
import { Stream } from "./stream.model";

@Table({
  tableName: "stream_transitions",
  timestamps: true,
  indexes: [{ unique: true, fields: ["programId", "fromStreamId"] }],
})
export class StreamTransition extends Model<
  InferAttributes<StreamTransition>,
  InferCreationAttributes<StreamTransition>
> {
  @Attribute(DataTypes.INTEGER)
  @PrimaryKey
  @AutoIncrement
  declare id: number;

  @Attribute(DataTypes.INTEGER)
  @NotNull
  declare programId: number;

  @Attribute(DataTypes.INTEGER)
  @NotNull
  declare fromStreamId: number;

  @Attribute(DataTypes.INTEGER)
  @NotNull
  declare toStreamId: number;

  /** Target level's displayOrder in `toStream` after completing `fromStream`. */
  @Attribute(DataTypes.INTEGER)
  @NotNull
  declare toLevelDisplayOrder: number;

  @Attribute(DataTypes.INTEGER)
  declare createdBy: number;

  @Attribute(DataTypes.INTEGER)
  declare updatedBy: number;

  @BelongsTo(() => Program, { foreignKey: "programId" })
  declare program?: NonAttribute<Program | null>;

  @BelongsTo(() => Stream, {
    foreignKey: "fromStreamId",
  })
  declare fromStream?: NonAttribute<Stream | null>;

  @BelongsTo(() => Stream, {
    foreignKey: "toStreamId",
  })
  declare toStream?: NonAttribute<Stream | null>;
}
