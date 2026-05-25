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
  BelongsTo,
  Default,
  HasMany,
  NotNull,
  PrimaryKey,
  Table,
  Unique,
} from "@sequelize/core/decorators-legacy";
import { RECEIVABLE_SOURCE_DRAFT_TYPE } from "../../domain/value-objects/receivable-standing.value-object";
import {
  RECEIVABLE_CYCLE_DAY,
  RECEIVABLE_SHORT_MONTH_THRESHOLD_DAYS,
} from "../../domain/value-objects/receivable-cycle-policy.value-object";
import { Franchise } from "@franchise-network/infrastructure/persistence/franchise.model";
import { Franchisee } from "@partner-identity/infrastructure/persistence/franchisee.model";
import type { ReceivablePlan } from "./receivable-plan.model";

@Table({ tableName: "receivable_templates", timestamps: true })
export class ReceivableTemplate extends Model<
  InferAttributes<ReceivableTemplate>,
  InferCreationAttributes<ReceivableTemplate>
> {
  @Attribute(DataTypes.INTEGER)
  @PrimaryKey
  @AutoIncrement
  declare id: number;

  @Attribute(DataTypes.STRING)
  @NotNull
  @Default(RECEIVABLE_SOURCE_DRAFT_TYPE)
  declare sourceDraftType: string;

  @Attribute(DataTypes.STRING)
  @NotNull
  @Unique("receivable_templates_source_draft_unique")
  declare sourceDraftId: string;

  @BelongsTo(() => Franchise, {
    foreignKey: "franchiseId",
    inverse: { as: "templates", type: "hasMany" },
  })
  declare franchise: NonAttribute<Franchise | null>;

  @Attribute(DataTypes.STRING)
  @NotNull
  declare franchiseId: string;

  @BelongsTo(() => Franchisee, {
    foreignKey: "franchiseeId",
    inverse: { as: "templates", type: "hasMany" },
  })
  declare franchisee: NonAttribute<Franchisee | null>;

  @Attribute(DataTypes.INTEGER)
  @NotNull
  declare franchiseeId: number;

  @Attribute(DataTypes.DECIMAL(10, 2))
  @NotNull
  declare franchiseFeePrincipal: number;

  @Attribute(DataTypes.DECIMAL(10, 2))
  declare downPaymentAmount: number | null;

  @Attribute(DataTypes.INTEGER)
  @NotNull
  declare installmentMonths: number;

  @Attribute(DataTypes.INTEGER)
  @Default(RECEIVABLE_CYCLE_DAY)
  declare cycleDay: number;

  @Attribute(DataTypes.INTEGER)
  @Default(RECEIVABLE_SHORT_MONTH_THRESHOLD_DAYS)
  declare shortMonthThresholdDays: number;

  @HasMany(() => require("./receivable-plan.model").ReceivablePlan, {
    foreignKey: "templateId",
  })
  declare plans: NonAttribute<ReceivablePlan[] | null>;

  declare createdAt: Date;
  declare updatedAt: Date;
}
