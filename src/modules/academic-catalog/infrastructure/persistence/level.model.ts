import {
  Model,
  InferAttributes,
  InferCreationAttributes,
  DataTypes,
  NonAttribute,
} from '@sequelize/core';
import {
  Attribute,
  BelongsTo,
  HasMany,
  PrimaryKey,
  AutoIncrement,
  NotNull,
  Table,
  Default,
} from '@sequelize/core/decorators-legacy';
import { Program } from './program.model';
import { Stream } from './stream.model';
import { Student } from '../../../../contexts/students/infrastructure/persistence/student.model';
import { CITrainingLevelLevel } from '../../../../contexts/ci-training-curriculum/infrastructure/persistence/ci-training-level-level.model';
import { Certificate } from '../../../../contexts/certification/infrastructure/persistence/certificate.model';
import { InventoryLevelTemplate } from '@inventory-management/infrastructure/persistence/inventory-level-template.model';
import { LevelInventoryItemSourceRecord } from '@inventory-management/infrastructure/source-persistence/level-inventory-item-source.model';
import { CITrainingLevel } from './ci-training-level.model';


@Table({
  tableName: 'levels',
  timestamps: true,
  indexes: [{ unique: true, fields: ['streamId', 'displayOrder'] }],
})
export class Level extends Model<
  InferAttributes<Level>,
  InferCreationAttributes<Level>
> {
  @Attribute(DataTypes.INTEGER)
  @PrimaryKey
  @AutoIncrement
  declare id: number;

  @Attribute(DataTypes.INTEGER)
  @NotNull
  declare streamId: number;

  @Attribute(DataTypes.INTEGER)
  @NotNull
  declare programId: number;

  @Attribute(DataTypes.STRING)
  @NotNull
  declare name: string;

  @Attribute(DataTypes.STRING)
  @NotNull
  declare code: string;

  @Attribute(DataTypes.INTEGER)
  @NotNull
  declare totalMarks: number;

  @Attribute(DataTypes.INTEGER)
  @NotNull
  declare passMark: number;

  @Attribute(DataTypes.INTEGER)
  @NotNull
  declare displayOrder: number;

  @Attribute(DataTypes.INTEGER)
  @Default(3)
  declare durationInMonths: number;

  @Attribute(DataTypes.INTEGER)
  declare ciTrainingLevelId: number;

  @Attribute(DataTypes.BOOLEAN)
  @Default(true)
  declare isActive: boolean;

  @Attribute(DataTypes.INTEGER)
  declare createdBy: number;

  @Attribute(DataTypes.INTEGER)
  declare updatedBy: number;

  @BelongsTo(() => Stream, { foreignKey: 'streamId' })
  declare stream?: NonAttribute<Stream | null>;

  @BelongsTo(() => Program, { foreignKey: 'programId' })
  declare program?: NonAttribute<Program | null>;

  @HasMany(() => Student, { foreignKey: 'levelId' })
  declare students?: NonAttribute<Student[]>;

  @HasMany(() => InventoryLevelTemplate, { foreignKey: 'levelId' })
  declare inventoryTemplates?: NonAttribute<InventoryLevelTemplate[]>;

  @HasMany(() => LevelInventoryItemSourceRecord, {
    foreignKey: {
      name: 'levelId',
      onDelete: 'CASCADE',
      onUpdate: 'CASCADE',
    },
  })
  declare sourceItems?: NonAttribute<LevelInventoryItemSourceRecord[]>;

  @HasMany(() => CITrainingLevelLevel, { foreignKey: 'levelId' })
  declare ciTrainingMappings?: NonAttribute<CITrainingLevelLevel[]>;

  @HasMany(() => Certificate, { foreignKey: 'levelId' })
  declare certificates?: NonAttribute<Certificate[]>;

  @BelongsTo(() => CITrainingLevel, { foreignKey: 'ciTrainingLevelId' })
  declare ciTrainingLevel?: NonAttribute<CITrainingLevel | null>;
}
