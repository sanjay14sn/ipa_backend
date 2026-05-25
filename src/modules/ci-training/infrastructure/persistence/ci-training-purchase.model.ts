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
  Default,
  HasMany,
  NotNull,
  PrimaryKey,
  Table,
} from "@sequelize/core/decorators-legacy";
import { CourseInstructor } from "@course-instructor/infrastructure/persistence/course-instructor.model";
import { CITrainingPurchasePackage } from "./ci-training-purchase-package.model";

@Table({ tableName: "ci_training_purchases", timestamps: true })
export class CITrainingPurchase extends Model<
  InferAttributes<CITrainingPurchase>,
  InferCreationAttributes<CITrainingPurchase>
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

  @Attribute(DataTypes.DECIMAL(10, 2))
  @NotNull
  declare totalAmount: number;

  @Attribute(DataTypes.STRING)
  @Default("INR")
  @NotNull
  declare currency: string;

  @Attribute(DataTypes.STRING)
  @Default("PENDING")
  @NotNull
  declare status: "PENDING" | "PAID" | "FAILED";

  @Attribute(DataTypes.INTEGER)
  declare paymentId: number | null;

  @Attribute(DataTypes.DATE)
  declare paymentInitiatedAt: Date | null;

  @Attribute(DataTypes.DATE)
  declare paidAt: Date | null;

  @Attribute(DataTypes.JSONB)
  declare metadata: Record<string, unknown> | null;

  @Attribute(DataTypes.INTEGER)
  declare createdBy: number | null;

  @Attribute(DataTypes.INTEGER)
  declare updatedBy: number | null;

  @BelongsTo(() => CourseInstructor, { foreignKey: "instructorId" })
  declare instructor?: NonAttribute<CourseInstructor | null>;

  @HasMany(() => CITrainingPurchasePackage, { foreignKey: "purchaseId" })
  declare packages?: NonAttribute<CITrainingPurchasePackage[]>;
}
