import {
  Model,
  InferAttributes,
  InferCreationAttributes,
  DataTypes,
} from "@sequelize/core";
import {
  Attribute,
  AutoIncrement,
  NotNull,
  PrimaryKey,
  Table,
} from "@sequelize/core/decorators-legacy";

@Table({ tableName: "student_fee_payments", timestamps: true })
export class StudentFeePayment extends Model<
  InferAttributes<StudentFeePayment>,
  InferCreationAttributes<StudentFeePayment>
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

  @Attribute(DataTypes.DECIMAL(10, 2))
  @NotNull
  declare amount: number;

  @Attribute(DataTypes.DATEONLY)
  declare dueDate: string | null;

  @Attribute(DataTypes.DATE)
  @NotNull
  declare paidAt: Date;

  @Attribute(DataTypes.STRING)
  @NotNull
  declare installmentLabel: string;

  @Attribute(DataTypes.INTEGER)
  declare installmentSequence: number | null;

  @Attribute(DataTypes.INTEGER)
  declare createdBy: number | null;

  declare createdAt: Date;
  declare updatedAt: Date;
}
