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
} from "@sequelize/core/decorators-legacy";

export type CompetitionStatus = "DRAFT" | "ACTIVE" | "CLOSED";
export type CompetitionType = "ONLINE" | "OFFLINE" | "BOTH";

@Table({ tableName: "competitions", timestamps: true })
export class Competition extends Model<
  InferAttributes<Competition>,
  InferCreationAttributes<Competition>
> {
  @Attribute(DataTypes.INTEGER)
  @PrimaryKey
  @AutoIncrement
  declare id: number;

  @Attribute(DataTypes.STRING)
  @NotNull
  declare title: string;

  @Attribute(DataTypes.TEXT)
  declare description: string | null;

  @Attribute(DataTypes.DECIMAL(10, 2))
  @NotNull
  declare baseFee: number;

  @Attribute(DataTypes.DATE)
  @NotNull
  declare closingDate: Date;

  @Attribute(DataTypes.DATE)
  declare competitionDate: Date | null;

  @Attribute(DataTypes.STRING)
  @Default("BOTH")
  declare type: CompetitionType;

  @Attribute(DataTypes.DECIMAL(10, 2))
  @Default(0)
  declare bothDiscountAmount: number;

  @Attribute(DataTypes.DECIMAL(10, 2))
  @Default(0)
  declare practicePaperCost: number;

  @Attribute(DataTypes.INTEGER)
  @Default(0)
  declare practicePaperCount: number;

  @Attribute(DataTypes.STRING)
  @Default("DRAFT")
  declare status: CompetitionStatus;

  @Attribute(DataTypes.STRING)
  declare venue: string | null;

  @Attribute(DataTypes.JSONB)
  @Default([])
  declare eligibility: number[];

  @Attribute(DataTypes.DECIMAL(10, 2))
  declare franchiseBenefit: number | null;

  @Attribute(DataTypes.INTEGER)
  @NotNull
  declare createdBy: number;

  @Attribute(DataTypes.INTEGER)
  declare updatedBy: number | null;

  declare createdAt: Date;
  declare updatedAt: Date;
}
