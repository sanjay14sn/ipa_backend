import {
  Model,
  InferAttributes,
  InferCreationAttributes,
  DataTypes,
} from "@sequelize/core";
import type { NonAttribute } from "@sequelize/core";
import {
  Attribute,
  AutoIncrement,
  BelongsTo,
  Default,
  NotNull,
  PrimaryKey,
  Table,
} from "@sequelize/core/decorators-legacy";
import { Competition } from "./competition.model";
import { Franchise } from "../../../franchise-network/infrastructure/persistence/franchise.model";

@Table({ tableName: "franchise_competitions", timestamps: true })
export class FranchiseCompetition extends Model<
  InferAttributes<FranchiseCompetition>,
  InferCreationAttributes<FranchiseCompetition>
> {
  @Attribute(DataTypes.INTEGER)
  @PrimaryKey
  @AutoIncrement
  declare id: number;

  @Attribute(DataTypes.INTEGER)
  @NotNull
  declare competitionId: number;

  @Attribute(DataTypes.STRING)
  @NotNull
  declare franchiseId: string;

  @Attribute(DataTypes.DECIMAL(10, 2))
  @Default(0)
  declare markupFee: number;

  @Attribute(DataTypes.JSONB)
  declare markupBreakdown: any[];

  @Attribute(DataTypes.BOOLEAN)
  @Default(false)
  declare isApproved: boolean; // True when Franchisee enables this for their center

  /** Centre-specific registration deadline (on or before competition closing date). */
  @Attribute(DataTypes.DATEONLY)
  declare franchiseClosingDate: string | null;

  @Attribute(DataTypes.INTEGER)
  @NotNull
  declare createdBy: number;

  @Attribute(DataTypes.INTEGER)
  declare updatedBy: number | null;

  declare createdAt: Date;
  declare updatedAt: Date;

  @BelongsTo(() => Competition, { foreignKey: "competitionId" })
  declare competition?: NonAttribute<Competition | null>;

  @BelongsTo(() => Franchise, { foreignKey: "franchiseId" })
  declare franchise?: NonAttribute<Franchise | null>;
}
