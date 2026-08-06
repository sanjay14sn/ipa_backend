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
  NotNull,
  PrimaryKey,
  Table,
  Unique,
} from "@sequelize/core/decorators-legacy";
import { ReceivablePlan } from "./receivable-plan.model";
import type { ReceivableItem } from "./receivable-item.model";

@Table({ tableName: "receivable_actions", timestamps: true, updatedAt: false })
export class ReceivableAction extends Model<
  InferAttributes<ReceivableAction>,
  InferCreationAttributes<ReceivableAction>
> {
  @Attribute(DataTypes.INTEGER)
  @PrimaryKey
  @AutoIncrement
  declare id: number;

  @Attribute(DataTypes.INTEGER)
  @NotNull
  declare planId: number;

  @BelongsTo(() => ReceivablePlan, {
    foreignKey: "planId",
  })
  declare plan: NonAttribute<ReceivablePlan | null>;

  @BelongsTo((s) => s.models.getOrThrow<ReceivableItem>("ReceivableItem"), {
    foreignKey: "itemId",
    inverse: { as: "actions", type: "hasMany" },
  })
  declare item: NonAttribute<ReceivableItem | null>;

  @Attribute(DataTypes.INTEGER)
  declare itemId: number | null;

  @Attribute(DataTypes.STRING)
  @NotNull
  declare actionType: string;

  @Attribute(DataTypes.STRING)
  @NotNull
  @Unique
  declare actionKey: string;

  @Attribute(DataTypes.JSONB)
  declare metadata: Record<string, unknown> | null;

  @Attribute(DataTypes.DATE)
  @NotNull
  @Default(DataTypes.NOW)
  declare occurredAt: Date;
}
