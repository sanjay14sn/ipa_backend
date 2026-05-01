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
  BelongsTo,
  HasMany,
  NotNull,
  Table,
  Default,
} from '@sequelize/core/decorators-legacy';
import { CourseInstructor } from './course-instructor.model';
import { TrainingLevel } from '../../../ci-training-curriculum/infrastructure/persistence/training-level.model';
import { CITrainingFee } from './ci-training-fee.model';

@Table({ tableName: 'ci_training', timestamps: true })
export class CITraining extends Model<
  InferAttributes<CITraining>,
  InferCreationAttributes<CITraining>
> {
  @Attribute(DataTypes.INTEGER)
  @PrimaryKey
  @AutoIncrement
  declare id: number;

  @Attribute(DataTypes.INTEGER)
  @NotNull
  declare instructorId: number;

  @Attribute(DataTypes.INTEGER)
  @NotNull
  declare trainingLevelId: number;

  @Attribute(DataTypes.DATEONLY)
  declare dateOfTraining: string | null;

  @Attribute(DataTypes.INTEGER)
  @NotNull
  declare displayOrder: number;

  @Attribute(DataTypes.DECIMAL(10, 2))
  @Default(0)
  declare amount: number;

  @Attribute(DataTypes.BOOLEAN)
  @Default(false)
  declare paid: boolean;

  @Attribute(DataTypes.BOOLEAN)
  @Default(false)
  declare isActive: boolean;

  @Attribute(DataTypes.BOOLEAN)
  @Default(false)
  declare isCompleted: boolean;

  @Attribute(DataTypes.DECIMAL(5, 2))
  declare marks: number | null;

  @Attribute(DataTypes.TEXT)
  declare additionalDetails: string | null;

  @BelongsTo(() => CourseInstructor, { foreignKey: 'instructorId' })
  declare instructor?: NonAttribute<CourseInstructor | null>;

  @BelongsTo(() => TrainingLevel, { foreignKey: 'trainingLevelId' })
  declare trainingLevel?: NonAttribute<TrainingLevel | null>;

  @HasMany(() => CITrainingFee, { foreignKey: 'ciTrainingId' })
  declare fees?: NonAttribute<CITrainingFee[]>;
}
