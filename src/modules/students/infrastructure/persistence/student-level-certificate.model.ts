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
import {
  StudentLevelProgression,
  type CertificateStatus,
  type CertificateDispatchStatus,
} from "./student-level-progression.model";
import { Student } from "./student.model";
import type { Level } from "../../../academic-catalog/infrastructure/persistence/level.model";
import type { CourseInstructor } from "../../../course-instructor/infrastructure/persistence/course-instructor.model";
import type { CertificateTemplate } from "../../../certification/infrastructure/persistence/certificate-template.model";

/**
 * One issued certificate, child of a StudentLevelProgression. A progression has
 * MANY of these — one per template attached to its level. Carries the certificate
 * + dispatch lifecycle (the same fields that used to live inline on the SLP row).
 * The row id is the public certificate handle and the dispatch line-item unit.
 */
@Table({ tableName: "student_level_certificates", timestamps: true })
export class StudentLevelCertificate extends Model<
  InferAttributes<StudentLevelCertificate>,
  InferCreationAttributes<StudentLevelCertificate>
> {
  @Attribute(DataTypes.INTEGER)
  @PrimaryKey
  @AutoIncrement
  declare id: number;

  @Attribute(DataTypes.INTEGER)
  @NotNull
  declare progressionId: number;

  @Attribute(DataTypes.INTEGER)
  @NotNull
  declare certificateTemplateId: number;

  // Denormalized from the progression (immutable, captured at request time).
  @Attribute(DataTypes.INTEGER)
  @NotNull
  declare studentId: number;

  @Attribute(DataTypes.INTEGER)
  @NotNull
  declare levelId: number;

  @Attribute(DataTypes.INTEGER)
  declare instructorId: number | null;

  @Attribute(DataTypes.STRING)
  @Default("NONE")
  declare certificateStatus: CertificateStatus;

  @Attribute(DataTypes.DATE)
  declare certificateRequestDate: Date | null;

  @Attribute(DataTypes.DATE)
  declare certificateIssuedAt: Date | null;

  @Attribute(DataTypes.STRING)
  declare certificatePdfPath: string | null;

  @Attribute(DataTypes.STRING)
  declare rejectionReason: string | null;

  @Attribute(DataTypes.STRING)
  @Default("NOT_DISPATCHED")
  declare certificateDispatchStatus: CertificateDispatchStatus;

  @Attribute(DataTypes.DATE)
  declare certificateDispatchedAt: Date | null;

  @Attribute(DataTypes.INTEGER)
  declare dispatchOrderId: number | null;

  @Attribute(DataTypes.DECIMAL(5, 2))
  declare marks: number | null;

  @Attribute(DataTypes.INTEGER)
  @NotNull
  declare createdBy: number;

  @Attribute(DataTypes.INTEGER)
  declare updatedBy: number | null;

  declare createdAt: Date;
  declare updatedAt: Date;

  @BelongsTo(() => StudentLevelProgression, { foreignKey: "progressionId" })
  declare progression?: NonAttribute<StudentLevelProgression | null>;

  @BelongsTo((s) => s.models.getOrThrow<CertificateTemplate>("CertificateTemplate"), { foreignKey: "certificateTemplateId" })
  declare template?: NonAttribute<CertificateTemplate | null>;

  @BelongsTo(() => Student, { foreignKey: "studentId" })
  declare student?: NonAttribute<Student | null>;

  @BelongsTo((s) => s.models.getOrThrow<Level>("Level"), { foreignKey: "levelId" })
  declare level?: NonAttribute<Level | null>;

  @BelongsTo((s) => s.models.getOrThrow<CourseInstructor>("CourseInstructor"), { foreignKey: "instructorId" })
  declare instructor?: NonAttribute<CourseInstructor | null>;
}
