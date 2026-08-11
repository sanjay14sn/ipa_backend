import {
  Model,
  InferAttributes,
  InferCreationAttributes,
  DataTypes,
  CreationOptional,
} from "@sequelize/core";
import type { NonAttribute } from "@sequelize/core";
import {
  Attribute,
  PrimaryKey,
  AutoIncrement,
  BelongsTo,
  Default,
  NotNull,
  Table,
} from "@sequelize/core/decorators-legacy";
import type { CourseInstructor } from "./course-instructor.model";
import type { Franchise } from "@franchise-network/infrastructure/persistence/franchise.model";

export type CourseInstructorFranchiseStatus = "ACTIVE" | "REMOVED";

/**
 * Membership ledger for multi-franchise CIs: one row per (CI, franchise)
 * attachment, INCLUDING the handler's own attachment so franchise-scoped
 * queries stay uniform. Handler identity is NOT flagged here — it lives
 * solely in course_instructor."franchiseId" so the two can never drift.
 * Detach flips status to REMOVED; re-attach revives the row (partial unique
 * uq_ci_franchises_active guards ACTIVE pairs). Snake_case columns via
 * `underscored` (convention for new tables; precedent: agreement_signatories).
 */
@Table({
  tableName: "course_instructor_franchises",
  underscored: true,
  timestamps: true,
  createdAt: "created_at",
  updatedAt: "updated_at",
})
export class CourseInstructorFranchise extends Model<
  InferAttributes<CourseInstructorFranchise>,
  InferCreationAttributes<CourseInstructorFranchise>
> {
  @Attribute(DataTypes.INTEGER)
  @PrimaryKey
  @AutoIncrement
  declare id: CreationOptional<number>;

  @Attribute({ type: DataTypes.INTEGER, columnName: "instructor_id" })
  @NotNull
  declare instructorId: number;

  @Attribute({ type: DataTypes.STRING, columnName: "franchise_id" })
  @NotNull
  declare franchiseId: string;

  @Attribute(DataTypes.STRING(16))
  @NotNull
  @Default("ACTIVE")
  declare status: CreationOptional<CourseInstructorFranchiseStatus>;

  @Attribute({ type: DataTypes.DATE, columnName: "attached_at" })
  @NotNull
  @Default(DataTypes.NOW)
  declare attachedAt: CreationOptional<Date>;

  @Attribute({ type: DataTypes.INTEGER, columnName: "attached_by" })
  declare attachedBy: number | null;

  @Attribute({ type: DataTypes.DATE, columnName: "removed_at" })
  declare removedAt: Date | null;

  @Attribute({ type: DataTypes.INTEGER, columnName: "removed_by" })
  declare removedBy: number | null;

  @BelongsTo((s) => s.models.getOrThrow<CourseInstructor>("CourseInstructor"), {
    foreignKey: "instructorId",
  })
  declare instructor?: NonAttribute<CourseInstructor | null>;

  @BelongsTo((s) => s.models.getOrThrow<Franchise>("Franchise"), {
    foreignKey: "franchiseId",
  })
  declare franchise?: NonAttribute<Franchise | null>;
}
