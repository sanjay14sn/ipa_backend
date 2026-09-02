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

export interface SessionAttendanceRosterItem {
  studentId: number;
  studentName: string;
  studentRollNo: string;
  status: "PRESENT" | "ABSENT" | "LATE" | "LEAVE";
  remarks?: string | null;
}

@Table({ tableName: "class_sessions", timestamps: true })
export class ClassSession extends Model<
  InferAttributes<ClassSession>,
  InferCreationAttributes<ClassSession>
> {
  @Attribute(DataTypes.INTEGER)
  @PrimaryKey
  @AutoIncrement
  declare id: number;

  @Attribute(DataTypes.STRING)
  @NotNull
  declare franchiseId: string;

  @Attribute(DataTypes.INTEGER)
  declare batchId: number | null;

  @Attribute(DataTypes.STRING)
  @NotNull
  declare batchName: string;

  @Attribute(DataTypes.STRING)
  @NotNull
  declare subject: string;

  @Attribute(DataTypes.STRING)
  @NotNull
  declare dayOfWeek: string;

  @Attribute(DataTypes.DATEONLY)
  @NotNull
  declare date: string;

  @Attribute(DataTypes.STRING)
  @NotNull
  declare startTime: string;

  @Attribute(DataTypes.STRING)
  @NotNull
  declare endTime: string;

  @Attribute(DataTypes.STRING)
  @NotNull
  declare roomNo: string;

  @Attribute(DataTypes.STRING)
  @NotNull
  declare instructorName: string;

  @Attribute(DataTypes.BOOLEAN)
  @Default(false)
  @NotNull
  declare isAttendanceMarked: boolean;

  @Attribute(DataTypes.JSONB)
  @Default([])
  @NotNull
  declare roster: SessionAttendanceRosterItem[];

  @Attribute(DataTypes.INTEGER)
  declare createdBy: number | null;

  @Attribute(DataTypes.INTEGER)
  declare updatedBy: number | null;

  declare createdAt: Date;
  declare updatedAt: Date;
}
