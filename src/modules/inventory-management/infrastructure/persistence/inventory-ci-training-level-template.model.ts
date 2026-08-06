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
  NotNull,
  PrimaryKey,
  Table,
} from "@sequelize/core/decorators-legacy";
import { InventoryItem } from "./inventory-item.model";
import type { CITrainingLevel } from "@academic-catalog/infrastructure/persistence/ci-training-level.model";

@Table({
  tableName: "inventory_ci_training_level_templates",
  timestamps: true,
  indexes: [
    {
      name: "uq_inv_ci_tl_template_level_item",
      unique: true,
      fields: ["ciTrainingLevelId", "inventoryItemId"],
    },
  ],
})
export class InventoryCITrainingLevelTemplate extends Model<
  InferAttributes<InventoryCITrainingLevelTemplate>,
  InferCreationAttributes<InventoryCITrainingLevelTemplate>
> {
  @Attribute(DataTypes.INTEGER)
  @PrimaryKey
  @AutoIncrement
  declare id: number;

  @Attribute(DataTypes.INTEGER)
  @NotNull
  declare ciTrainingLevelId: number;

  @Attribute(DataTypes.INTEGER)
  @NotNull
  declare inventoryItemId: number;

  @Attribute(DataTypes.INTEGER)
  @NotNull
  declare defaultQuantity: number;

  @BelongsTo((s) => s.models.getOrThrow<CITrainingLevel>("CITrainingLevel"), { foreignKey: "ciTrainingLevelId" })
  declare trainingLevel?: NonAttribute<CITrainingLevel | null>;

  @BelongsTo(() => InventoryItem, { foreignKey: "inventoryItemId" })
  declare inventoryItem?: NonAttribute<InventoryItem | null>;
}
