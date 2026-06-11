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
import { Student } from "../../../students/infrastructure/persistence/student.model";
import { Stream } from "../../../academic-catalog/infrastructure/persistence/stream.model";

export type StreamCertificateStatus = "PENDING" | "ISSUED";
export type StreamCertificateDispatchStatus = "NOT_DISPATCHED" | "DISPATCHED";

@Table({
  tableName: "student_stream_certifications",
  timestamps: true,
  // One certification per (student, stream) — the idempotency backstop for
  // the auto-issue trigger's find-or-create and the backfill's ON CONFLICT.
  indexes: [
    {
      unique: true,
      name: "uq_ssc_student_stream",
      fields: ["studentId", "streamId"],
    },
  ],
})
export class StudentStreamCertification extends Model<
  InferAttributes<StudentStreamCertification>,
  InferCreationAttributes<StudentStreamCertification>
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
  declare streamId: number;

  @Attribute(DataTypes.INTEGER)
  @NotNull
  declare programId: number;

  @Attribute(DataTypes.STRING)
  @NotNull
  declare franchiseId: string;

  @Attribute(DataTypes.STRING)
  @Default("PENDING")
  declare certificateStatus: StreamCertificateStatus;

  @Attribute(DataTypes.DATE)
  declare certificateIssuedAt: Date | null;

  @Attribute(DataTypes.STRING)
  declare certificatePdfPath: string | null;

  @Attribute(DataTypes.STRING)
  @Default("NOT_DISPATCHED")
  declare certificateDispatchStatus: StreamCertificateDispatchStatus;

  @Attribute(DataTypes.DATE)
  declare certificateDispatchedAt: Date | null;

  @Attribute(DataTypes.INTEGER)
  declare dispatchOrderId: number | null;

  @Attribute(DataTypes.INTEGER)
  @NotNull
  declare createdBy: number;

  @Attribute(DataTypes.INTEGER)
  declare updatedBy: number | null;

  declare createdAt: Date;
  declare updatedAt: Date;

  @BelongsTo(() => Student, { foreignKey: "studentId" })
  declare student?: NonAttribute<Student | null>;

  @BelongsTo(() => Stream, { foreignKey: "streamId" })
  declare stream?: NonAttribute<Stream | null>;
}
