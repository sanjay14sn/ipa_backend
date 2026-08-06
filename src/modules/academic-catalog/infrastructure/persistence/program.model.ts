import {
  Model,
  InferAttributes,
  InferCreationAttributes,
  DataTypes,
} from "@sequelize/core";
import type { NonAttribute } from "@sequelize/core";
import {
  Attribute,
  HasMany,
  PrimaryKey,
  AutoIncrement,
  NotNull,
  Unique,
  Table,
  Default,
} from "@sequelize/core/decorators-legacy";
import { Stream } from "./stream.model";
import { Level } from "./level.model";
import { StreamTransition } from "./stream-transition.model";
import type { Student } from "../../../students/infrastructure/persistence/student.model";
import type { CourseInstructor } from "@course-instructor/infrastructure/persistence/course-instructor.model";
import type { CertificateTemplate } from "../../../certification/infrastructure/persistence/certificate-template.model";
import type { Agreement } from "@contracting/infrastructure/persistence/agreement.model";
import type { ProgramKit } from "@inventory-management/infrastructure/persistence/program-kit.model";

@Table({ tableName: "program", timestamps: true })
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

  @HasMany(() => Stream, { foreignKey: "programId" })
  declare streams?: NonAttribute<Stream[]>;

  @HasMany(() => Level, { foreignKey: "programId" })
  declare levels?: NonAttribute<Level[]>;

  @HasMany(() => StreamTransition, { foreignKey: "programId" })
  declare streamTransitions?: NonAttribute<StreamTransition[]>;

  @HasMany((s) => s.models.getOrThrow<Student>("Student"), { foreignKey: "programId" })
  declare students?: NonAttribute<Student[]>;

  @HasMany((s) => s.models.getOrThrow<CourseInstructor>("CourseInstructor"), { foreignKey: "programId" })
  declare instructors?: NonAttribute<CourseInstructor[]>;

  @HasMany((s) => s.models.getOrThrow<CertificateTemplate>("CertificateTemplate"), { foreignKey: "programId" })
  declare certificateTemplates?: NonAttribute<CertificateTemplate[]>;

  @HasMany(
    (s) => s.models.getOrThrow<Agreement>("Agreement"),
    { foreignKey: "programId" },
  )
  declare agreements?: NonAttribute<Agreement[]>;

  @HasMany((s) => s.models.getOrThrow<ProgramKit>("ProgramKit"), { foreignKey: "programId" })
  declare programKits?: NonAttribute<ProgramKit[]>;
}
