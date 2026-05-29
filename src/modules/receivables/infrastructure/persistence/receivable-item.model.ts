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
  HasMany,
  NotNull,
  PrimaryKey,
  Table,
} from "@sequelize/core/decorators-legacy";
import { ReceivablePlan } from "./receivable-plan.model";
import { FranchiseePayment } from "@billing/infrastructure/persistence/franchisee-payment.model";
import { ReceivableAction } from "./receivable-action.model";

@Table({ tableName: "receivable_items", timestamps: true })
export class ReceivableItem extends Model<
  InferAttributes<ReceivableItem>,
  InferCreationAttributes<ReceivableItem>
> {
  @Attribute(DataTypes.INTEGER)
  @PrimaryKey
  @AutoIncrement
  declare id: number;

  @BelongsTo(() => ReceivablePlan, {
    foreignKey: "planId",
    inverse: { as: "items", type: "hasMany" },
  })
  declare plan: NonAttribute<ReceivablePlan | null>;

  @Attribute(DataTypes.INTEGER)
  @NotNull
  declare planId: number;

  @Attribute(DataTypes.STRING)
  @NotNull
  declare kind: string;

  @Attribute(DataTypes.INTEGER)
  declare sequenceNumber: number | null;

  @Attribute(DataTypes.STRING)
  @NotNull
  declare label: string;

  /**
   * @deprecated Mirror of `principalAmount` retained for one release while
   * readers migrate. New code should use `principalAmount` (pre-GST),
   * `gstAmount`, or `payableAmount` depending on intent.
   */
  @Attribute(DataTypes.DECIMAL(10, 2))
  @NotNull
  declare amount: number;

  @Attribute(DataTypes.DECIMAL(10, 2))
  @NotNull
  declare principalAmount: number;

  @Attribute(DataTypes.DECIMAL(10, 2))
  @NotNull
  declare gstAmount: number;

  @Attribute(DataTypes.DECIMAL(10, 2))
  @NotNull
  declare payableAmount: number;

  @Attribute(DataTypes.BOOLEAN)
  @NotNull
  declare isGstInclusive: boolean;

  @Attribute(DataTypes.STRING)
  @NotNull
  declare status: string;

  @Attribute(DataTypes.DATE)
  declare dueAt: Date | null;

  @Attribute(DataTypes.DATE)
  declare paidAt: Date | null;

  @Attribute(DataTypes.INTEGER)
  declare paymentId: number | null;

  @Attribute(DataTypes.INTEGER)
  declare waivedBy: number | null;

  @Attribute(DataTypes.DATE)
  declare waivedAt: Date | null;

  @Attribute(DataTypes.STRING)
  declare waiveReason: string | null;

  @BelongsTo(() => FranchiseePayment, { foreignKey: "paymentId" })
  declare payment: NonAttribute<FranchiseePayment | null>;

  @Attribute(DataTypes.BOOLEAN)
  @NotNull
  declare isInitialPayable: boolean;

  @Attribute(DataTypes.INTEGER)
  @NotNull
  declare sortOrder: number;

  @HasMany(() => ReceivableAction, { foreignKey: "itemId" })
  declare actions: NonAttribute<ReceivableAction[] | null>;
}
