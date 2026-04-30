import {
  Model,
  InferAttributes,
  InferCreationAttributes,
  DataTypes,
  NonAttribute,
} from '@sequelize/core';
import {
  Attribute,
  HasMany,
  PrimaryKey,
  AutoIncrement,
  NotNull,
  Unique,
  Table,
  Default,
} from '@sequelize/core/decorators-legacy';
import { Stream } from './stream.model';
import { Level } from './level.model';
import { StreamTransition } from './stream-transition.model';
import { Franchise } from '@franchise-network/infrastructure/persistence/franchise.model';
import { Student } from '../../../../contexts/students/infrastructure/persistence/student.model';
import { TrainingLevel } from '../../../../contexts/ci-training-curriculum/infrastructure/persistence/training-level.model';
import { CourseInstructor } from '../../../../contexts/course-instructor/infrastructure/persistence/course-instructor.model';
import { Certificate } from '../../../../contexts/certification/infrastructure/persistence/certificate.model';
import { CertificateTemplate } from '../../../../contexts/certification/infrastructure/persistence/certificate-template.model';
import { Agreement } from '@contracting/infrastructure/persistence/agreement.model';
import { ProgramKit } from '@inventory-management/infrastructure/persistence/program-kit.model';

@Table({ tableName: 'program', timestamps: true })
export class Program extends Model<
  InferAttributes<Program>,
  InferCreationAttributes<Program>
> {
  @Attribute(DataTypes.INTEGER)
  @PrimaryKey
  @AutoIncrement
  declare id: number;

  @Attribute(DataTypes.STRING)
  @NotNull
  @Unique
  declare name: string;

  @Attribute(DataTypes.STRING)
  declare code: string | null;

  @Attribute(DataTypes.TEXT)
  declare description: string | null;

  @Attribute(DataTypes.BOOLEAN)
  @Default(true)
  declare isActive: boolean;

  @Attribute(DataTypes.INTEGER)
  declare createdBy: number;

  @Attribute(DataTypes.INTEGER)
  declare updatedBy: number;

  @HasMany(() => Stream, { foreignKey: 'programId' })
  declare streams?: NonAttribute<Stream[]>;

  @HasMany(() => Level, { foreignKey: 'programId' })
  declare levels?: NonAttribute<Level[]>;

  @HasMany(() => StreamTransition, { foreignKey: 'programId' })
  declare streamTransitions?: NonAttribute<StreamTransition[]>;

  @HasMany(() => Franchise, {
    foreignKey: {
      name: 'programId',
      onDelete: 'SET NULL',
      onUpdate: 'CASCADE',
    },
  })
  declare franchises?: NonAttribute<Franchise[]>;

  @HasMany(() => Student, { foreignKey: 'programId' })
  declare students?: NonAttribute<Student[]>;

  @HasMany(() => TrainingLevel, { foreignKey: 'programId' })
  declare trainingLevels?: NonAttribute<TrainingLevel[]>;

  @HasMany(() => CourseInstructor, { foreignKey: 'programId' })
  declare instructors?: NonAttribute<CourseInstructor[]>;

  @HasMany(() => Certificate, { foreignKey: 'programId' })
  declare certificates?: NonAttribute<Certificate[]>;

  @HasMany(() => CertificateTemplate, { foreignKey: 'programId' })
  declare certificateTemplates?: NonAttribute<CertificateTemplate[]>;

  @HasMany(() => Agreement, { foreignKey: 'programId' })
  declare agreements?: NonAttribute<Agreement[]>;

  @HasMany(() => ProgramKit, { foreignKey: 'programId' })
  declare programKits?: NonAttribute<ProgramKit[]>;
}
