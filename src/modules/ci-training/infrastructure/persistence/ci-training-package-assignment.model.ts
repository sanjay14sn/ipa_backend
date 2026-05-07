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
  Default,
  NotNull,
  PrimaryKey,
  Table,
} from '@sequelize/core/decorators-legacy';
import { CourseInstructor } from '@course-instructor/infrastructure/persistence/course-instructor.model';

@Table({
  tableName: 'ci_training_package_assignments',
  timestamps: true,
  indexes: [
    {
      name: 'uq_ci_training_package_assignments_instructor_order',
      unique: true,
      fields: ['instructorId', 'packageOrder'],
    },
    {
      name: 'uq_ci_training_package_assignments_instructor_code',
      unique: true,
      fields: ['instructorId', 'code'],
    },
    {
      name: 'idx_ci_training_package_assignments_instructor_active',
      fields: ['instructorId', 'isActive'],
    },
  ],
})
export class CITrainingPackageAssignment extends Model<
  InferAttributes<CITrainingPackageAssignment>,
  InferCreationAttributes<CITrainingPackageAssignment>
> {
  @Attribute(DataTypes.INTEGER)
  @PrimaryKey
  @AutoIncrement
  declare id: number;

  @Attribute(DataTypes.INTEGER)
  @NotNull
  declare instructorId: number;

  @Attribute(DataTypes.STRING)
  @NotNull
  declare franchiseId: string;

  @Attribute(DataTypes.INTEGER)
  @NotNull
  declare programId: number;

  @Attribute(DataTypes.STRING)
  @NotNull
  declare name: string;

  @Attribute(DataTypes.STRING)
  @NotNull
  declare code: string;

  @Attribute(DataTypes.TEXT)
  declare description: string | null;

  @Attribute(DataTypes.INTEGER)
  @NotNull
  declare packageOrder: number;

  @Attribute(DataTypes.DECIMAL(10, 2))
  @NotNull
  declare fee: number;

  @Attribute(DataTypes.STRING)
  @Default('INR')
  @NotNull
  declare currency: string;

  @Attribute(DataTypes.JSONB)
  @NotNull
  declare trainingLevelIds: number[];

  @Attribute(DataTypes.BOOLEAN)
  @Default(true)
  @NotNull
  declare isActive: boolean;

  @Attribute(DataTypes.INTEGER)
  declare assignedBy: number | null;

  @BelongsTo(() => CourseInstructor, { foreignKey: 'instructorId' })
  declare instructor?: NonAttribute<CourseInstructor | null>;
}
