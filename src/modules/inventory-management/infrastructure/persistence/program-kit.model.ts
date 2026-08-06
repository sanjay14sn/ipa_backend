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
import type { Program } from "@academic-catalog/infrastructure/persistence/program.model";
import { InventoryItem } from "./inventory-item.model";
import { FranchiseProgramKit } from "./franchise-program-kit.model";

@Table({
  tableName: "program_kit",
  timestamps: true,
  indexes: [
    {
      unique: true,
      fields: ["programId", "inventoryItemId"],
      name: "program_kit_program_id_inventory_item_id_unique",
    },
    {
      fields: ["programId"],
      name: "program_kit_program_id",
    },
    {
      fields: ["inventoryItemId"],
      name: "program_kit_inventory_item_id",
    },
  ],
})
export class ProgramKit extends Model<
  InferAttributes<ProgramKit>,
  InferCreationAttributes<ProgramKit>
> {
  @Attribute(DataTypes.INTEGER)
  @PrimaryKey
  @AutoIncrement
  declare id: number;

  @Attribute(DataTypes.INTEGER)
  @NotNull
  declare programId: number;

  @BelongsTo((s) => s.models.getOrThrow<Program>("Program"), { foreignKey: "programId" })
  declare program?: NonAttribute<Program | null>;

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

  @HasMany(() => FranchiseProgramKit, {
    foreignKey: {
      name: "programKitId",
      onDelete: "CASCADE",
      onUpdate: "CASCADE",
    },
  })
  declare franchiseAssignments?: NonAttribute<FranchiseProgramKit[]>;
}
