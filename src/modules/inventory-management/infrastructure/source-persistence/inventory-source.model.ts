import {
  Model,
  InferAttributes,
  InferCreationAttributes,
  DataTypes,
  NonAttribute,
} from '@sequelize/core';
import {
  Attribute,
  PrimaryKey,
  AutoIncrement,
  NotNull,
  Unique,
  Table,
  Default,
  BelongsTo,
  HasMany,
} from '@sequelize/core/decorators-legacy';
import { InventoryCategoryRecord } from '../persistence/inventory-category.model';
import { Level } from '@academic-catalog/infrastructure/persistence/level.model';
import { Program } from '@academic-catalog/infrastructure/persistence/program.model';
import { LevelInventoryItemSourceRecord } from './level-inventory-item-source.model';
import { InventorySupplierSourceRecord } from '@procurement/infrastructure/source-persistence/inventory-supplier-source.model';

@Table({ tableName: 'inventory', timestamps: true })
export class InventorySourceRecord extends Model<
  InferAttributes<InventorySourceRecord>,
  InferCreationAttributes<InventorySourceRecord>
> {
  @Attribute(DataTypes.INTEGER)
  @PrimaryKey
  @AutoIncrement
  declare id: number;

  @Attribute(DataTypes.STRING)
  @NotNull
  declare name: string;

  @Attribute(DataTypes.STRING)
  @NotNull
  @Unique
  declare sku: string;

  @Attribute(DataTypes.TEXT)
  declare description: string | null;

  @Attribute(DataTypes.INTEGER)
  @NotNull
  declare categoryId: number;

  @BelongsTo(() => InventoryCategoryRecord, {
    foreignKey: {
      name: 'categoryId',
      onDelete: 'RESTRICT',
      onUpdate: 'CASCADE',
    },
  })
  declare category?: NonAttribute<InventoryCategoryRecord | null>;

  @Attribute(DataTypes.INTEGER)
  declare levelId: number | null;

  @Attribute(DataTypes.INTEGER)
  declare programId: number | null;

  @BelongsTo(() => Level, { foreignKey: 'levelId' })
  declare level?: NonAttribute<Level | null>;

  @BelongsTo(() => Program, { foreignKey: 'programId' })
  declare program?: NonAttribute<Program | null>;

  @Attribute(DataTypes.DECIMAL(10, 2))
  @NotNull
  declare unitPrice: number;

  @Attribute(DataTypes.INTEGER)
  @Default(0)
  declare stockQuantity: number;

  @Attribute(DataTypes.INTEGER)
  @Default(0)
  declare restockThreshold: number;

  @Attribute(DataTypes.BOOLEAN)
  @Default(true)
  declare isActive: boolean;

  @Attribute(DataTypes.INTEGER)
  declare createdBy: number | null;

  @Attribute(DataTypes.INTEGER)
  declare updatedBy: number | null;

  @HasMany(() => LevelInventoryItemSourceRecord, {
    foreignKey: {
      name: 'inventoryId',
      onDelete: 'CASCADE',
      onUpdate: 'CASCADE',
    },
  })
  declare levelItems?: NonAttribute<LevelInventoryItemSourceRecord[]>;

  @HasMany(() => InventorySupplierSourceRecord, { foreignKey: 'inventoryId' })
  declare suppliers?: NonAttribute<InventorySupplierSourceRecord[]>;
}
