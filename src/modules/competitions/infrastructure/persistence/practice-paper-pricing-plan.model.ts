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

@Table({ tableName: "practice_paper_pricing_plans", timestamps: true })
export class PracticePaperPricingPlan extends Model<
  InferAttributes<PracticePaperPricingPlan>,
  InferCreationAttributes<PracticePaperPricingPlan>
> {
  @Attribute(DataTypes.INTEGER)
  @PrimaryKey
  @AutoIncrement
  declare id: number;

  @Attribute(DataTypes.STRING)
  @NotNull
  declare name: string;

  @Attribute(DataTypes.TEXT)
  declare description: string | null;

  @Attribute(DataTypes.INTEGER)
  @Default(0)
  @NotNull
  declare paidQuestionPapers: number;

  @Attribute(DataTypes.INTEGER)
  @Default(0)
  @NotNull
  declare bonusQuestionPapers: number;

  @Attribute(DataTypes.DECIMAL(10, 2))
  @Default(0)
  @NotNull
  declare priceInr: number;

  @Attribute(DataTypes.BOOLEAN)
  @Default(true)
  @NotNull
  declare isActive: boolean;

  @Attribute(DataTypes.INTEGER)
  @Default(0)
  @NotNull
  declare displayOrder: number;

  @Attribute(DataTypes.DATE)
  declare startsAt: Date | null;

  @Attribute(DataTypes.DATE)
  declare endsAt: Date | null;

  declare createdAt: Date;
  declare updatedAt: Date;
}
