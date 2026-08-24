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
  NotNull,
  PrimaryKey,
  Table,
} from "@sequelize/core/decorators-legacy";
import { Competition, type CompetitionType } from "./competition.model";
import { Franchise } from "../../../franchise-network/infrastructure/persistence/franchise.model";
import { Student } from "../../../students/infrastructure/persistence/student.model";
import { Level } from "../../../academic-catalog/infrastructure/persistence/level.model";

export type PaymentStatus = "PENDING" | "COMPLETED" | "FAILED";

@Table({ tableName: "student_competition_registrations", timestamps: true })
export class StudentCompetitionRegistration extends Model<
  InferAttributes<StudentCompetitionRegistration>,
  InferCreationAttributes<StudentCompetitionRegistration>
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
  @NotNull
  declare competitionId: number;

  @Attribute(DataTypes.DATE)
  @NotNull
  declare registrationDate: Date;

  @Attribute(DataTypes.STRING)
  @NotNull
  declare typeSelected: CompetitionType;

  @Attribute(DataTypes.BOOLEAN)
  @Default(false)
  declare includePracticePaper: boolean;

  @Attribute(DataTypes.DECIMAL(10, 2))
  @NotNull
  declare totalFeePaid: number;

  @Attribute(DataTypes.STRING)
  @Default("PENDING")
  declare paymentStatus: PaymentStatus;

  @Attribute(DataTypes.BOOLEAN)
  @Default(false)
  declare isPaidToFranchise: boolean;

  // Snapshot of student's completed level at the time of registration
  @Attribute(DataTypes.INTEGER)
  declare completedLevelId: number | null;

  @Attribute(DataTypes.STRING)
  declare razorpayOrderId: string | null;

  @Attribute(DataTypes.STRING)
  declare razorpayPaymentId: string | null;

  @Attribute(DataTypes.INTEGER)
  @NotNull
  declare createdBy: number;

  @Attribute(DataTypes.INTEGER)
  declare updatedBy: number | null;

  declare createdAt: Date;
  declare updatedAt: Date;

  @BelongsTo(() => Student, { foreignKey: "studentId" })
  declare student?: NonAttribute<Student | null>;

  @BelongsTo(() => Franchise, { foreignKey: "franchiseId" })
  declare franchise?: NonAttribute<Franchise | null>;

  @BelongsTo(() => Competition, { foreignKey: "competitionId" })
  declare competition?: NonAttribute<Competition | null>;

  @BelongsTo(() => Level, { foreignKey: "completedLevelId" })
  declare completedLevel?: NonAttribute<Level | null>;
}
