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
  NotNull,
  PrimaryKey,
  Table,
} from "@sequelize/core/decorators-legacy";
import { CourseInstructor } from "@course-instructor/infrastructure/persistence/course-instructor.model";
import { FranchiseePayment } from "@billing/infrastructure/persistence/franchisee-payment.model";

@Table({
  tableName: "ci_training_receivables",
  timestamps: true,
  indexes: [
    {
      name: "uq_ci_training_receivables_instructor_order",
      unique: true,
      fields: ["instructorId", "receivableOrder"],
    },
    {
      name: "idx_ci_training_receivables_instructor_status",
      fields: ["instructorId", "status"],
    },
  ],
})
export class CITrainingReceivable extends Model<
  InferAttributes<CITrainingReceivable>,
  InferCreationAttributes<CITrainingReceivable>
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
  declare programId: number;

  @Attribute(DataTypes.INTEGER)
  @NotNull
  declare receivableOrder: number;

  @Attribute(DataTypes.STRING)
  @NotNull
  declare label: string;

  @Attribute(DataTypes.INTEGER)
  @NotNull
  declare levelFrom: number;

  @Attribute(DataTypes.INTEGER)
  @NotNull
  declare levelTo: number;

  /** Snapshot of [{id, name, code, displayOrder}] frozen at creation time. */
  @Attribute(DataTypes.JSONB)
  @NotNull
  @Default([])
  declare trainingLevelIds: { id: number; name: string; code: string; displayOrder: number }[];

  @Attribute(DataTypes.DECIMAL(10, 2))
  @NotNull
  @Default(0)
  declare fee: number;

  /** pending | paid | waived */
  @Attribute(DataTypes.STRING)
  @NotNull
  @Default("pending")
  declare status: string;

  @Attribute(DataTypes.INTEGER)
  declare paymentId: number | null;

  @Attribute(DataTypes.DATE)
  declare paidAt: Date | null;

  @Attribute(DataTypes.INTEGER)
  declare waivedBy: number | null;

  @Attribute(DataTypes.DATE)
  declare waivedAt: Date | null;

  @Attribute(DataTypes.STRING)
  declare waiveReason: string | null;

  @Attribute(DataTypes.INTEGER)
  declare createdBy: number | null;

  @Attribute(DataTypes.INTEGER)
  declare updatedBy: number | null;

  @BelongsTo(() => CourseInstructor, { foreignKey: "instructorId" })
  declare instructor?: NonAttribute<CourseInstructor | null>;

  @BelongsTo(() => FranchiseePayment, { foreignKey: "paymentId" })
  declare payment?: NonAttribute<FranchiseePayment | null>;
}

// Re-export legacy name so existing imports compile during migration
export { CITrainingReceivable as CITrainingInstallment };
