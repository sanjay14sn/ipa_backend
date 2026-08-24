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
  BelongsTo,
  NotNull,
  PrimaryKey,
  Table,
} from "@sequelize/core/decorators-legacy";
import { LearningStudentBatch } from "./learning-student-batch.model";

@Table({ tableName: "learning_batch_students", timestamps: true, updatedAt: false })
export class LearningBatchStudent extends Model<
  InferAttributes<LearningBatchStudent>,
  InferCreationAttributes<LearningBatchStudent>
> {
  @Attribute(DataTypes.INTEGER)
  @PrimaryKey
  @AutoIncrement
  declare id: number;

  @Attribute(DataTypes.INTEGER)
  @NotNull
  declare batchId: number;

  @Attribute(DataTypes.INTEGER)
  @NotNull
  declare studentId: number;

  declare createdAt: Date;

  @BelongsTo(() => LearningStudentBatch, { foreignKey: "batchId" })
  declare batch?: NonAttribute<LearningStudentBatch | null>;
}
