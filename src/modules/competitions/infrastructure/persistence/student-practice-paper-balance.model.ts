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

@Table({ tableName: "student_practice_paper_balances", timestamps: true })
export class StudentPracticePaperBalance extends Model<
  InferAttributes<StudentPracticePaperBalance>,
  InferCreationAttributes<StudentPracticePaperBalance>
> {
  @Attribute(DataTypes.INTEGER)
  @PrimaryKey
  @AutoIncrement
  declare id: number;

  @Attribute(DataTypes.INTEGER)
  @NotNull
  declare studentId: number;

  @Attribute(DataTypes.INTEGER)
  @Default(0)
  @NotNull
  declare remainingCredits: number;

  declare createdAt: Date;
  declare updatedAt: Date;
}
