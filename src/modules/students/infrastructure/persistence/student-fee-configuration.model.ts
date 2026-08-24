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
  Unique,
} from "@sequelize/core/decorators-legacy";

export type StudentFeeRuleType =
  | "REG_PLUS_FULL_COURSE"
  | "REG_PLUS_FIRST_MONTH"
  | "REG_ONLY"
  | "CUSTOM";

export type StudentFeeDurationOption = "level" | "custom";
export type StudentFeeSessionsOption = "3" | "4" | "5" | "custom";

@Table({ tableName: "student_fee_configurations", timestamps: true })
export class StudentFeeConfiguration extends Model<
  InferAttributes<StudentFeeConfiguration>,
  InferCreationAttributes<StudentFeeConfiguration>
> {
  @Attribute(DataTypes.INTEGER)
  @PrimaryKey
  @AutoIncrement
  declare id: number;

  @Attribute(DataTypes.INTEGER)
  @NotNull
  @Unique
  declare studentId: number;

  @Attribute(DataTypes.STRING)
  @NotNull
  declare franchiseId: string;

  @Attribute(DataTypes.STRING)
  @NotNull
  declare feeRule: StudentFeeRuleType;

  @Attribute(DataTypes.DECIMAL(10, 2))
  @Default(0)
  @NotNull
  declare registrationFee: number;

  @Attribute(DataTypes.DECIMAL(10, 2))
  @Default(0)
  @NotNull
  declare courseFee: number;

  @Attribute(DataTypes.DECIMAL(10, 2))
  @Default(0)
  @NotNull
  declare totalPayable: number;

  @Attribute(DataTypes.DECIMAL(10, 2))
  @Default(0)
  @NotNull
  declare monthlyFee: number;

  @Attribute(DataTypes.DATEONLY)
  @NotNull
  declare startDate: string;

  @Attribute(DataTypes.DATEONLY)
  @NotNull
  declare endDate: string;

  @Attribute(DataTypes.BOOLEAN)
  @Default(false)
  @NotNull
  declare isManualEndDate: boolean;

  @Attribute(DataTypes.STRING)
  @Default("level")
  @NotNull
  declare durationOption: StudentFeeDurationOption;

  @Attribute(DataTypes.INTEGER)
  @Default(3)
  @NotNull
  declare durationMonths: number;

  @Attribute(DataTypes.STRING)
  @Default("4")
  @NotNull
  declare sessionsOption: StudentFeeSessionsOption;

  @Attribute(DataTypes.INTEGER)
  @Default(4)
  @NotNull
  declare sessionsPerMonth: number;

  @Attribute(DataTypes.INTEGER)
  @Default(30)
  @NotNull
  declare installmentDays: number;

  @Attribute(DataTypes.DATEONLY)
  declare nextDueDate: string | null;

  @Attribute(DataTypes.DECIMAL(10, 2))
  declare nextDueAmount: number | null;

  @Attribute(DataTypes.INTEGER)
  declare createdBy: number | null;

  @Attribute(DataTypes.INTEGER)
  declare updatedBy: number | null;

  declare createdAt: Date;
  declare updatedAt: Date;
}
