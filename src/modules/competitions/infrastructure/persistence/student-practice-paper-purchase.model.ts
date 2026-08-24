import {
  Model,
  InferAttributes,
  InferCreationAttributes,
  DataTypes,
} from "@sequelize/core";
import {
  Attribute,
  AutoIncrement,
  Default,
  NotNull,
  PrimaryKey,
  Table,
} from "@sequelize/core/decorators-legacy";

export type PracticePaperPurchaseStatus = "PENDING" | "COMPLETED" | "FAILED";

@Table({ tableName: "student_practice_paper_purchases", timestamps: true })
export class StudentPracticePaperPurchase extends Model<
  InferAttributes<StudentPracticePaperPurchase>,
  InferCreationAttributes<StudentPracticePaperPurchase>
> {
  @Attribute(DataTypes.INTEGER)
  @PrimaryKey
  @AutoIncrement
  declare id: number;

  @Attribute(DataTypes.INTEGER)
  @NotNull
  declare studentId: number;

  @Attribute(DataTypes.STRING)
  @NotNull
  declare franchiseId: string;

  @Attribute(DataTypes.INTEGER)
  declare planId: number | null;

  @Attribute(DataTypes.INTEGER)
  @Default(0)
  @NotNull
  declare paidQuestionPapers: number;

  @Attribute(DataTypes.INTEGER)
  @Default(0)
  @NotNull
  declare bonusQuestionPapers: number;

  @Attribute(DataTypes.INTEGER)
  @Default(0)
  @NotNull
  declare creditsGranted: number;

  @Attribute(DataTypes.DECIMAL(10, 2))
  @Default(0)
  @NotNull
  declare amountInr: number;

  @Attribute(DataTypes.STRING)
  @Default("PENDING")
  @NotNull
  declare paymentStatus: PracticePaperPurchaseStatus;

  @Attribute(DataTypes.STRING)
  declare razorpayOrderId: string | null;

  @Attribute(DataTypes.STRING)
  declare razorpayPaymentId: string | null;

  declare createdAt: Date;
  declare updatedAt: Date;
}
