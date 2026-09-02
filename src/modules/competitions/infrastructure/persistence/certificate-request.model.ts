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
import { Competition } from "./competition.model";
import { Franchise } from "../../../franchise-network/infrastructure/persistence/franchise.model";
import { Student } from "../../../students/infrastructure/persistence/student.model";
import { StudentCompetitionRegistration } from "./student-competition-registration.model";

export type CertificateRequestStatus = "PENDING" | "APPROVED" | "REJECTED";

@Table({ tableName: "certificate_requests", timestamps: true })
export class CertificateRequest extends Model<
  InferAttributes<CertificateRequest>,
  InferCreationAttributes<CertificateRequest>
> {
  @Attribute(DataTypes.INTEGER)
  @PrimaryKey
  @AutoIncrement
  declare id: number;

  /** The student this certificate is for. */
  @Attribute(DataTypes.INTEGER)
  @NotNull
  declare studentId: number;

  /** The franchise that submitted the request. */
  @Attribute(DataTypes.STRING)
  @NotNull
  declare franchiseId: string;

  /** The competition the student participated in. */
  @Attribute(DataTypes.INTEGER)
  @NotNull
  declare competitionId: number;

  /** The paid registration that backs this request. */
  @Attribute(DataTypes.INTEGER)
  @NotNull
  declare registrationId: number;

  @Attribute(DataTypes.STRING)
  @Default("PENDING")
  declare status: CertificateRequestStatus;

  /** Admin note on approval or reason for rejection. */
  @Attribute(DataTypes.TEXT)
  declare adminNote: string | null;

  /** Admin user who actioned the request. */
  @Attribute(DataTypes.INTEGER)
  declare actionedBy: number | null;

  /** When the admin approved / rejected. */
  @Attribute(DataTypes.DATE)
  declare actionedAt: Date | null;

  /** Franchisee user who submitted the request. */
  @Attribute(DataTypes.INTEGER)
  @NotNull
  declare createdBy: number;

  declare createdAt: Date;
  declare updatedAt: Date;

  @BelongsTo(() => Student, { foreignKey: "studentId" })
  declare student?: NonAttribute<Student | null>;

  @BelongsTo(() => Franchise, { foreignKey: "franchiseId" })
  declare franchise?: NonAttribute<Franchise | null>;

  @BelongsTo(() => Competition, { foreignKey: "competitionId" })
  declare competition?: NonAttribute<Competition | null>;

  @BelongsTo(() => StudentCompetitionRegistration, { foreignKey: "registrationId" })
  declare registration?: NonAttribute<StudentCompetitionRegistration | null>;
}
