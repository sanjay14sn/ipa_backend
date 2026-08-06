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
import { Student } from "./student.model";
import type { Level } from "../../../academic-catalog/infrastructure/persistence/level.model";
import type { CourseInstructor } from "../../../course-instructor/infrastructure/persistence/course-instructor.model";

export type StudentLevelProgressionStatus =
  | "ENROLLED"
  | "UNDERGOING"
  | "COMPLETED"
  | "FAILED";

export type CertificateStatus = "NONE" | "PENDING" | "ISSUED" | "REJECTED";
export type CertificateDispatchStatus = "NOT_DISPATCHED" | "DISPATCHED";
export type StudentProgressionLifecycleStatus =
  | "ACTIVE"
  | "EXTENDED"
  | "INVALIDATED"
  | "REACTIVATED";

@Table({ tableName: "student_level_progressions", timestamps: true })
export class StudentLevelProgression extends Model<
  InferAttributes<StudentLevelProgression>,
  InferCreationAttributes<StudentLevelProgression>
> {
  @Attribute(DataTypes.INTEGER)
  @PrimaryKey
  @AutoIncrement
  declare id: number;

  @Attribute(DataTypes.INTEGER)
  @NotNull
  declare studentId: number;

  @Attribute(DataTypes.INTEGER)
  @NotNull
  declare levelId: number;

  @Attribute(DataTypes.STRING)
  @Default("ENROLLED")
  declare status: StudentLevelProgressionStatus;

  // The level's totalMarks is the single source of truth for what was on
  // offer — progression rows only carry the student's obtained `marks`.
  // (Removed `theoryMarks` and `totalMarks` columns; see migration 003.)
  @Attribute(DataTypes.DECIMAL(5, 2))
  declare marks: number | null;

  @Attribute(DataTypes.INTEGER)
  declare instructorId: number | null;

  @Attribute(DataTypes.BOOLEAN)
  @Default(false)
  declare materialsOrdered: boolean;

  @Attribute(DataTypes.DATE)
  declare materialsOrderedAt: Date | null;

  @Attribute(DataTypes.DATE)
  declare completedAt: Date | null;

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

  // ── Certificate dispatch lifecycle ──────────────────────────────────────────
  // The SLP row IS the dispatch line item; `dispatchOrderId` FKs the dispatch
  // order header. Once `certificateDispatchStatus === 'DISPATCHED'`, the row
  // is locked from re-dispatch (idempotency guard enforced in the entity).
  @Attribute(DataTypes.STRING)
  @Default("NOT_DISPATCHED")
  declare certificateDispatchStatus: CertificateDispatchStatus;

  @Attribute(DataTypes.DATE)
  declare certificateDispatchedAt: Date | null;

  @Attribute(DataTypes.INTEGER)
  declare dispatchOrderId: number | null;

  @Attribute(DataTypes.STRING)
  @Default("ACTIVE")
  declare lifecycleStatus: StudentProgressionLifecycleStatus | null;

  @Attribute(DataTypes.DATEONLY)
  declare lifecycleExtendedUntil: string | null;

  @Attribute(DataTypes.DATE)
  declare lifecycleInvalidatedAt: Date | null;

  @Attribute(DataTypes.STRING)
  declare lifecycleInvalidationReason: string | null;

  @Attribute(DataTypes.DATE)
  declare lifecycleReactivatedAt: Date | null;

  @Attribute(DataTypes.INTEGER)
  declare lifecycleManagedBy: number | null;

  @Attribute(DataTypes.INTEGER)
  @NotNull
  declare createdBy: number;

  @Attribute(DataTypes.INTEGER)
  declare updatedBy: number | null;

  declare createdAt: Date;
  declare updatedAt: Date;

  @BelongsTo(() => Student, { foreignKey: "studentId" })
  declare student?: NonAttribute<Student | null>;

  @BelongsTo((s) => s.models.getOrThrow<Level>("Level"), { foreignKey: "levelId" })
  declare level?: NonAttribute<Level | null>;

  @BelongsTo((s) => s.models.getOrThrow<CourseInstructor>("CourseInstructor"), { foreignKey: "instructorId" })
  declare instructor?: NonAttribute<CourseInstructor | null>;
}
