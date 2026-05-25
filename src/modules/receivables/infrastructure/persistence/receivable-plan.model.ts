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
} from "@sequelize/core/decorators-legacy";
import { ReceivableTemplate } from "./receivable-template.model";
import { Franchise } from "@franchise-network/infrastructure/persistence/franchise.model";
import { Franchisee } from "@partner-identity/infrastructure/persistence/franchisee.model";
import type { Agreement } from "@contracting/infrastructure/persistence/agreement.model";
import type { ReceivableItem } from "./receivable-item.model";

@Table({ tableName: "receivable_plans", timestamps: true })
export class ReceivablePlan extends Model<
  InferAttributes<ReceivablePlan>,
  InferCreationAttributes<ReceivablePlan>
> {
  @Attribute(DataTypes.INTEGER)
  @PrimaryKey
  @AutoIncrement
  declare id: number;

  @BelongsTo(() => ReceivableTemplate, {
    foreignKey: "templateId",
    inverse: { as: "plans", type: "hasMany" },
  })
  declare template: NonAttribute<ReceivableTemplate | null>;

  @Attribute(DataTypes.INTEGER)
  declare templateId: number | null;

  @Attribute(DataTypes.STRING)
  @NotNull
  declare sourceType: string;

  @Attribute(DataTypes.STRING)
  @NotNull
  @Unique("receivable_plans_source_unique")
  declare sourceId: string;

  @BelongsTo(() => Franchise, {
    foreignKey: "franchiseId",
    inverse: { as: "plans", type: "hasMany" },
  })
  declare franchise: NonAttribute<Franchise | null>;

  @Attribute(DataTypes.STRING)
  @NotNull
  declare franchiseId: string;

  @BelongsTo(() => Franchisee, {
    foreignKey: "franchiseeId",
    inverse: { as: "plans", type: "hasMany" },
  })
  declare franchisee: NonAttribute<Franchisee | null>;

  @Attribute(DataTypes.INTEGER)
  @NotNull
  declare franchiseeId: number;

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
