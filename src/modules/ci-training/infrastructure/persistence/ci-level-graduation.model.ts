import {
  Model,
  InferAttributes,
  InferCreationAttributes,
  DataTypes,
  NonAttribute,
} from '@sequelize/core';
import {
  Attribute,
  AutoIncrement,
  BelongsTo,
  NotNull,
  PrimaryKey,
  Table,
} from '@sequelize/core/decorators-legacy';
import { CourseInstructor } from '@course-instructor/infrastructure/persistence/course-instructor.model';
import { CITrainingLevel } from '@academic-catalog/infrastructure/persistence/ci-training-level.model';

@Table({ tableName: 'ci_level_graduation', timestamps: true })
export class CILevelGraduation extends Model<
  InferAttributes<CILevelGraduation>,
  InferCreationAttributes<CILevelGraduation>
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

  @Attribute(DataTypes.DECIMAL(5, 2))
  declare marks: number | null;

  @Attribute(DataTypes.DATEONLY)
  @NotNull
  declare graduationDate: string;

  @Attribute(DataTypes.STRING)
  declare certificateNumber: string | null;

  @Attribute(DataTypes.TEXT)
  declare notes: string | null;

  @Attribute(DataTypes.INTEGER)
  declare approvedBy: number | null;

  @BelongsTo(() => CourseInstructor, { foreignKey: 'instructorId' })
  declare instructor?: NonAttribute<CourseInstructor | null>;

  @BelongsTo(() => CITrainingLevel, { foreignKey: 'trainingLevelId' })
  declare trainingLevel?: NonAttribute<CITrainingLevel | null>;
}

