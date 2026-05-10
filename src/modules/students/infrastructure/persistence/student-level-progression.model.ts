import {
  Model,
  InferAttributes,
  InferCreationAttributes,
  DataTypes,
} from '@sequelize/core';
import {
  Attribute,
  AutoIncrement,
  Default,
  NotNull,
  PrimaryKey,
  Table,
} from '@sequelize/core/decorators-legacy';

export type StudentLevelProgressionStatus =
  | 'ENROLLED'
  | 'UNDERGOING'
  | 'COMPLETED'
  | 'FAILED';

export type CertificateStatus = 'NONE' | 'PENDING' | 'ISSUED' | 'REJECTED';

@Table({ tableName: 'student_level_progressions', timestamps: true })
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
  @Default('ENROLLED')
  declare status: StudentLevelProgressionStatus;

  @Attribute(DataTypes.DECIMAL(5, 2))
  declare marks: number | null;

  @Attribute(DataTypes.DECIMAL(5, 2))
  declare theoryMarks: number | null;

  @Attribute(DataTypes.DECIMAL(5, 2))
  declare totalMarks: number | null;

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
  @Default('NONE')
  declare certificateStatus: CertificateStatus;

  @Attribute(DataTypes.DATE)
  declare certificateRequestDate: Date | null;

  @Attribute(DataTypes.DATE)
  declare certificateIssuedAt: Date | null;

  @Attribute(DataTypes.STRING)
  declare certificatePdfPath: string | null;

  @Attribute(DataTypes.STRING)
  declare rejectionReason: string | null;

  @Attribute(DataTypes.INTEGER)
  @NotNull
  declare createdBy: number;

  @Attribute(DataTypes.INTEGER)
  declare updatedBy: number | null;
}
