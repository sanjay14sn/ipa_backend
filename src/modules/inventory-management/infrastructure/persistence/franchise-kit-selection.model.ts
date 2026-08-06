import {
  DataTypes,
  InferAttributes,
  InferCreationAttributes,
  Model,
} from "@sequelize/core";
import type { NonAttribute } from "@sequelize/core";
import {
  AllowNull,
  Attribute,
  AutoIncrement,
  BelongsTo,
  Default,
  NotNull,
  PrimaryKey,
  Table,
} from "@sequelize/core/decorators-legacy";
import type { Franchise } from "@franchise-network/infrastructure/persistence/franchise.model";
import { FranchiseKitItem } from "./franchise-kit-item.model";

@Table({
  tableName: "franchise_kit_selection",
  timestamps: true,
  indexes: [
    {
      unique: true,
      fields: ["franchiseId", "franchiseKitItemId"],
      name: "franchise_kit_selection_franchise_id_kit_item_id_unique",
    },
    {
      fields: ["franchiseId"],
      name: "franchise_kit_selection_franchise_id",
    },
    {
      fields: ["franchiseKitItemId"],
      name: "franchise_kit_selection_franchise_kit_item_id",
    },
  ],
})
export class FranchiseKitSelection extends Model<
  InferAttributes<FranchiseKitSelection>,
  InferCreationAttributes<FranchiseKitSelection>
> {
  @Attribute(DataTypes.INTEGER)
  @PrimaryKey
  @AutoIncrement
  declare id: number;

  @Attribute(DataTypes.STRING)
  @NotNull
  declare franchiseId: string;

  @BelongsTo((s) => s.models.getOrThrow<Franchise>("Franchise"), { foreignKey: "franchiseId" })
  declare franchise?: NonAttribute<Franchise | null>;

  @Attribute(DataTypes.INTEGER)
  @NotNull
  declare franchiseKitItemId: number;

  @BelongsTo(() => FranchiseKitItem, {
    foreignKey: {
      name: "franchiseKitItemId",
      onDelete: "CASCADE",
      onUpdate: "CASCADE",
    },
  })
  declare franchiseKitItem?: NonAttribute<FranchiseKitItem | null>;

  @Attribute(DataTypes.INTEGER)
  @NotNull
  @Default(1)
  declare quantity: number;

  @Attribute(DataTypes.DECIMAL(10, 2))
  @AllowNull(true)
  declare unitPriceOverride: number | null;
}
