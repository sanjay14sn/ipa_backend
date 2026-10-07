import {
  Model,
  InferAttributes,
  InferCreationAttributes,
  DataTypes,
} from "@sequelize/core";
import type { NonAttribute } from "@sequelize/core";
import {
  Attribute,
  PrimaryKey,
  AutoIncrement,
  BelongsTo,
  NotNull,
  Table,
  Default,
  Unique,
} from "@sequelize/core/decorators-legacy";
import { StudentStatus } from "@students/domain/entities/student.entity";
import type { Franchise } from "@franchise-network/infrastructure/persistence/franchise.model";
import type { Program } from "@academic-catalog/infrastructure/persistence/program.model";
import type { Level } from "@academic-catalog/infrastructure/persistence/level.model";

@Table({ tableName: "students", timestamps: true })
export class Student extends Model<
  InferAttributes<Student>,
  InferCreationAttributes<Student>
> {
  @Attribute(DataTypes.INTEGER)
  @PrimaryKey
  @AutoIncrement
  declare id: number;

  @Attribute(DataTypes.STRING)
  @NotNull
  declare franchiseId: string;

  @Attribute(DataTypes.INTEGER)
  @NotNull
  declare programId: number;

  /**
   * Agreement in force at enrolment. Nullable until the legacy backfill's
   * orphan count reaches zero in prod (NOT NULL deferred to a later release).
   */
  @Attribute(DataTypes.INTEGER)
  declare enrolledAgreementId: number | null;

  @Attribute(DataTypes.INTEGER)
  @NotNull
  declare levelId: number;

  @Attribute(DataTypes.STRING)
  @NotNull
  declare name: string;

  @Attribute(DataTypes.STRING)
  @NotNull
  declare rollNo: string;

  @Attribute(DataTypes.STRING)
  @Unique
  declare code: string | null;

  @Attribute(DataTypes.STRING)
  declare programCode: string | null;

  @Attribute(DataTypes.STRING)
  declare franchiseCode: string | null;

  @Attribute(DataTypes.INTEGER)
  declare rollSeq: number | null;

  @Attribute(DataTypes.STRING)
  @NotNull
  declare sex: string;

  @Attribute(DataTypes.DATEONLY)
  @NotNull
  declare dateOfBirth: string;

  @Attribute(DataTypes.BOOLEAN)
  @Default(false)
  declare existing: boolean;

  @Attribute(DataTypes.STRING)
  declare fatherName: string | null;

  @Attribute(DataTypes.STRING)
  declare fatherOccupation: string | null;

  @Attribute(DataTypes.STRING)
  declare fatherQualification: string | null;

  @Attribute(DataTypes.STRING)
  declare motherName: string | null;

  @Attribute(DataTypes.STRING)
  declare motherOccupation: string | null;

  @Attribute(DataTypes.STRING)
  declare motherQualification: string | null;

  @Attribute(DataTypes.STRING)
  declare residentialAddress: string | null;

  @Attribute(DataTypes.STRING)
  declare fatherContactNo: string | null;

  @Attribute(DataTypes.STRING)
  declare motherContactNo: string | null;

  @Attribute(DataTypes.STRING)
  declare email: string | null;

  @Attribute(DataTypes.STRING)
  declare standard: string | null;

  @Attribute(DataTypes.STRING)
  @Default("active")
  declare status: StudentStatus;

  @Attribute(DataTypes.STRING)
  @Default("Not Requested")
  declare idIssued: string;

  @Attribute(DataTypes.DATEONLY)
  declare idIssueDate: string | null;

  @Attribute(DataTypes.DATE)
  declare idRequestedAt: Date | null;

  @Attribute(DataTypes.DATEONLY)
  declare dateOfJoining: string;

  @Attribute(DataTypes.DATEONLY)
  declare deactivateDate: string | null;

  @Attribute(DataTypes.INTEGER)
  @NotNull
  declare createdBy: number;

  @Attribute(DataTypes.INTEGER)
  declare updatedBy: number | null;

  /** uploads/-relative path of the profile photo; NULL = initials monogram. */
  @Attribute(DataTypes.STRING)
  declare photoPath: string | null;

  @Attribute(DataTypes.STRING)
  declare password: string | null;

  @Attribute(DataTypes.VIRTUAL)
  @Default(false)
  declare materialsOrdered?: boolean;

  /** Populated on franchise list rows by StudentFeeConfigurationService.attachSummaries. */
  @Attribute(DataTypes.VIRTUAL)
  declare feeConfiguration?: NonAttribute<{
    configured: boolean;
    nextDueDate: string | null;
    nextDueAmount: number | null;
    totalPayable: number | null;
    feeRule?: string;
  }>;

  @BelongsTo((s) => s.models.getOrThrow<Franchise>("Franchise"), { foreignKey: "franchiseId" })
  declare franchise?: NonAttribute<Franchise | null>;

  @BelongsTo((s) => s.models.getOrThrow<Program>("Program"), { foreignKey: "programId" })
  declare program?: NonAttribute<Program | null>;

  @BelongsTo((s) => s.models.getOrThrow<Level>("Level"), { foreignKey: "levelId" })
  declare level?: NonAttribute<Level | null>;
}
