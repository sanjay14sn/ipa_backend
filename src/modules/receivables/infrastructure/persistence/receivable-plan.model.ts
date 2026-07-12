import {
  DataTypes,
  InferAttributes,
  InferCreationAttributes,
  Model,
} from "@sequelize/core";
import type { NonAttribute } from "@sequelize/core";
import {
  Attribute,
  AutoIncrement,
  NotNull,
  PrimaryKey,
  Table,
  Unique,
  BelongsTo,
  HasMany,
  Default,
} from "@sequelize/core/decorators-legacy";
import type { Agreement } from "@contracting/infrastructure/persistence/agreement.model";
import type { ReceivableItem } from "./receivable-item.model";

/**
 * The money owed under ONE agreement (UNIQUE agreementId — the only party
 * linkage; franchise/franchisee resolve through the agreements join,
 * migration 20260712120600). scheduleMode: anchored = date-driven EMI,
 * sequential = CI training unlock.
 */
@Table({ tableName: "receivable_plans", timestamps: true })
export class ReceivablePlan extends Model<
  InferAttributes<ReceivablePlan>,
  InferCreationAttributes<ReceivablePlan>
> {
  @Attribute(DataTypes.INTEGER)
  @PrimaryKey
  @AutoIncrement
  declare id: number;

  @BelongsTo(
    () =>
      require("../../../contracting/infrastructure/persistence/agreement.model")
        .Agreement,
    { foreignKey: "agreementId" },
  )
  declare agreement: NonAttribute<Agreement | null>;

  @Attribute(DataTypes.INTEGER)
  @NotNull
  @Unique
  declare agreementId: number;

  @Attribute(DataTypes.STRING(16))
  @NotNull
  @Default("anchored")
  declare scheduleMode: string;

  @Attribute(DataTypes.STRING)
  @NotNull
  declare standing: string;

  @Attribute(DataTypes.INTEGER)
  declare initialPayableItemId: number | null;

  @Attribute(DataTypes.INTEGER)
  @NotNull
  declare cycleDay: number;

  @Attribute(DataTypes.INTEGER)
  @NotNull
  declare shortMonthThresholdDays: number;

  @Attribute(DataTypes.DATE)
  declare anchorPaidAt: Date | null;

  @Attribute(DataTypes.STRING)
  declare holdReason: string | null;

  @Attribute(DataTypes.DATE)
  declare completedAt: Date | null;

  @HasMany(() => require("./receivable-item.model").ReceivableItem, {
    foreignKey: "planId",
  })
  declare items: NonAttribute<ReceivableItem[] | null>;

  declare createdAt: Date;
  declare updatedAt: Date;
}
