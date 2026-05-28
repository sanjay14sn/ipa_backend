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
} from "@sequelize/core/decorators-legacy";
import { AgreementStatus } from "@shared/enums/domain.enums";
import { Franchise } from "@franchise-network/infrastructure/persistence/franchise.model";
import { Franchisee } from "@partner-identity/infrastructure/persistence/franchisee.model";
import { Program } from "@academic-catalog/infrastructure/persistence/program.model";
import { CourseInstructor } from "@course-instructor/infrastructure/persistence/course-instructor.model";

@Table({ tableName: "ci_agreements", timestamps: true })
export class CIAgreementModel extends Model<
  InferAttributes<CIAgreementModel>,
  InferCreationAttributes<CIAgreementModel>
> {
  @Attribute(DataTypes.INTEGER)
  @PrimaryKey
  @AutoIncrement
  declare id: number;

  @Attribute(DataTypes.STRING)
  @NotNull
  declare franchiseId: string;

  @BelongsTo(() => Franchise, { foreignKey: "franchiseId" })
  declare franchise?: NonAttribute<Franchise | null>;

  @Attribute(DataTypes.INTEGER)
  @NotNull
  declare franchiseeId: number;

  @BelongsTo(() => Franchisee, { foreignKey: "franchiseeId" })
  declare franchisee?: NonAttribute<Franchisee | null>;

  @Attribute(DataTypes.INTEGER)
  @NotNull
  declare courseInstructorId: number;

  @BelongsTo(() => CourseInstructor, { foreignKey: "courseInstructorId" })
  declare courseInstructor?: NonAttribute<CourseInstructor | null>;

  @Attribute(DataTypes.INTEGER)
  declare programId: number | null;

  @BelongsTo(() => Program, { foreignKey: "programId" })
  declare program?: NonAttribute<Program | null>;

  @Attribute(DataTypes.STRING)
  @NotNull
  declare title: string;

  @Attribute(DataTypes.DATEONLY)
  declare validFrom: string | null;

  @Attribute(DataTypes.DATEONLY)
  declare validUntil: string | null;

  @Attribute(DataTypes.INTEGER)
  declare tenure: number | null;

  /** Per-month CI earnings — copied from the franchise agreement's ciShare at time of issuance. */
  @Attribute(DataTypes.DECIMAL(10, 2))
  declare ciShare: number | null;

  @Attribute(DataTypes.BOOLEAN)
  @NotNull
  @Default(false)
  declare ciSigned: boolean;

  @Attribute(DataTypes.DATE)
  declare ciSignedAt: Date | null;

  @Attribute(DataTypes.BOOLEAN)
  @NotNull
  @Default(false)
  declare franchiseeSigned: boolean;

  @Attribute(DataTypes.DATE)
  declare franchiseeSignedAt: Date | null;

  @Attribute(DataTypes.DATE)
  declare dateOfSigning: Date | null;

  @Attribute(DataTypes.STRING)
  @NotNull
  @Default(AgreementStatus.Approved)
  declare status: AgreementStatus;

  @Attribute(DataTypes.JSONB)
  declare metadata: Record<string, unknown> | null;

  @Attribute(DataTypes.DATE)
  declare expiresAt: Date | null;
}
