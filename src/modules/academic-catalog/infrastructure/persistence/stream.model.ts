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
  HasMany,
  PrimaryKey,
  AutoIncrement,
  NotNull,
  Table,
  Default,
} from "@sequelize/core/decorators-legacy";
import { Program } from "./program.model";
import { Level } from "./level.model";
import { StreamTransition } from "./stream-transition.model";

@Table({ tableName: "stream", timestamps: true })
export class Stream extends Model<
  InferAttributes<Stream>,
  InferCreationAttributes<Stream>
> {
  @Attribute(DataTypes.INTEGER)
  @PrimaryKey
  @AutoIncrement
  declare id: number;

  @Attribute(DataTypes.STRING)
  @NotNull
  declare name: string;

  /** Owning program; required for new rows (older rows may be null until backfilled). */
  @Attribute(DataTypes.INTEGER)
  declare programId: number | null;

  @Attribute(DataTypes.INTEGER)
  declare minAge: number | null;

  @Attribute(DataTypes.INTEGER)
  declare maxAge: number | null;

  @Attribute(DataTypes.INTEGER)
  @Default(0)
  declare displayOrder: number;

  @Attribute(DataTypes.TEXT)
  declare description: string | null;

  @Attribute(DataTypes.BOOLEAN)
  @Default(true)
  declare isActive: boolean;

  @Attribute(DataTypes.BOOLEAN)
  @Default(true)
  declare hasStartingKit: boolean;

  @Attribute(DataTypes.INTEGER)
  declare createdBy: number;

  @Attribute(DataTypes.INTEGER)
  declare updatedBy: number;

  @BelongsTo(() => Program, { foreignKey: "programId" })
  declare program?: NonAttribute<Program | null>;

  @HasMany(() => Level, { foreignKey: "streamId" })
  declare levels?: NonAttribute<Level[]>;

  @HasMany(() => StreamTransition, {
    foreignKey: "fromStreamId",
    inverse: "fromStream",
  })
  declare outgoingTransitions?: NonAttribute<StreamTransition[]>;

  @HasMany(() => StreamTransition, {
    foreignKey: "toStreamId",
    inverse: "toStream",
  })
  declare incomingTransitions?: NonAttribute<StreamTransition[]>;
}
