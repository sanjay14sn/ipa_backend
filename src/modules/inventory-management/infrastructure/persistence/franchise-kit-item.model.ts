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
} from "@sequelize/core/decorators-legacy";
import { InventoryItem } from "./inventory-item.model";
import { FranchiseKitSelection } from "./franchise-kit-selection.model";

@Table({
  tableName: "franchise_kit_item",
  timestamps: true,
  indexes: [
    {
      unique: true,
      fields: ["programId", "inventoryItemId"],
      name: "franchise_kit_item_program_inventory_unique",
    },
  ],
})
export class FranchiseKitItem extends Model<
  InferAttributes<FranchiseKitItem>,
  InferCreationAttributes<FranchiseKitItem>
> {
  @Attribute(DataTypes.INTEGER)
  @PrimaryKey
  @AutoIncrement
  declare id: number;

  @Attribute(DataTypes.INTEGER)
  @NotNull
  declare programId: number;

  @Attribute(DataTypes.INTEGER)
  @NotNull
  declare inventoryItemId: number;

  @BelongsTo(() => InventoryItem, {
    foreignKey: {
      name: "inventoryItemId",
      onDelete: "CASCADE",
      onUpdate: "CASCADE",
    },
  })
  declare inventoryItem?: InventoryItem;

  @Attribute(DataTypes.INTEGER)
  @Default(1)
  declare defaultQuantity: number;

  @Attribute(DataTypes.BOOLEAN)
  @Default(true)
  declare isActive: boolean;

  @HasMany(() => FranchiseKitSelection, {
    foreignKey: {
      name: "franchiseKitItemId",
      onDelete: "CASCADE",
      onUpdate: "CASCADE",
    },
  })
  declare franchiseSelections?: NonAttribute<FranchiseKitSelection[]>;
}
