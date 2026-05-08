import {
  Model,
  InferAttributes,
  InferCreationAttributes,
  DataTypes,
  NonAttribute,
} from '@sequelize/core';
import {
  Attribute,
  PrimaryKey,
  AutoIncrement,
  BelongsTo,
  NotNull,
  Table,
  Default,
} from '@sequelize/core/decorators-legacy';
import { Student } from '../../../students/infrastructure/persistence/student.model';
import { CourseInstructor } from '@course-instructor/infrastructure/persistence/course-instructor.model';
import { Franchise } from '@franchise-network/infrastructure/persistence/franchise.model';
import { Program } from '@academic-catalog/infrastructure/persistence/program.model';
import { Level } from '@academic-catalog/infrastructure/persistence/level.model';

@Table({ tableName: 'certificate', timestamps: true })
export class Certificate extends Model<
  InferAttributes<Certificate>,
  InferCreationAttributes<Certificate>
> {
  @Attribute(DataTypes.INTEGER)
  @PrimaryKey
  @AutoIncrement
  declare id: number;

  @Attribute(DataTypes.INTEGER)
  @NotNull
  declare studentId: number;

  @BelongsTo(() => Student, { foreignKey: 'studentId' })
  declare student?: NonAttribute<Student | null>;

  @Attribute(DataTypes.INTEGER)
  declare instructorId: number | null;

  @BelongsTo(() => CourseInstructor, { foreignKey: 'instructorId' })
  declare instructor?: NonAttribute<CourseInstructor | null>;

  @Attribute(DataTypes.STRING)
  @NotNull
  declare franchiseId: string;

  @BelongsTo(() => Franchise, { foreignKey: 'franchiseId' })
  declare franchise?: NonAttribute<Franchise | null>;

  @Attribute(DataTypes.INTEGER)
  @NotNull
  declare programId: number;

  @BelongsTo(() => Program, { foreignKey: 'programId' })
  declare program?: NonAttribute<Program | null>;

  @Attribute(DataTypes.INTEGER)
  @NotNull
  declare levelId: number;

  @BelongsTo(() => Level, { foreignKey: 'levelId' })
  declare level?: NonAttribute<Level | null>;

  @Attribute(DataTypes.DATEONLY)
  declare requestDate: string;

  @Attribute(DataTypes.DECIMAL(5, 2))
  declare marksObtained: number | null;

  @Attribute(DataTypes.DECIMAL(5, 2))
  declare totalMarks: number | null;

  @Attribute(DataTypes.DATEONLY)
  declare issueDate: string | null;

  @Attribute(DataTypes.STRING)
  @Default('Pending')
  declare status: 'Pending' | 'Issued' | 'Rejected';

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
