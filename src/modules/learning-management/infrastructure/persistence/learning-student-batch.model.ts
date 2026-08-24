import {
  Model,
  InferAttributes,
  InferCreationAttributes,
  DataTypes,
} from "@sequelize/core";
import type { NonAttribute } from "@sequelize/core";
import {
  Attribute,
  AutoIncrement,
  Default,
  HasMany,
  NotNull,
  PrimaryKey,
  Table,
} from "@sequelize/core/decorators-legacy";
import { LearningBatchStudent } from "./learning-batch-student.model";

@Table({ tableName: "learning_student_batches", timestamps: true })
export class LearningStudentBatch extends Model<
  InferAttributes<LearningStudentBatch>,
  InferCreationAttributes<LearningStudentBatch>
> {
  @Attribute(DataTypes.INTEGER)
  @PrimaryKey
  @AutoIncrement
  declare id: number;

  @Attribute(DataTypes.STRING)
  @NotNull
  declare franchiseId: string;

  @Attribute(DataTypes.STRING)
  @NotNull
  declare name: string;

  @Attribute(DataTypes.INTEGER)
  declare levelId: number | null;

  @Attribute(DataTypes.INTEGER)
  declare coordinatorInstructorId: number | null;

  @Attribute(DataTypes.BOOLEAN)
  @Default(true)
  @NotNull
  declare isActive: boolean;

  @Attribute(DataTypes.INTEGER)
  declare createdBy: number | null;

  @Attribute(DataTypes.INTEGER)
  declare updatedBy: number | null;

  declare createdAt: Date;
  declare updatedAt: Date;

  @HasMany(() => LearningBatchStudent, { foreignKey: "batchId" })
  declare members?: NonAttribute<LearningBatchStudent[]>;
}
