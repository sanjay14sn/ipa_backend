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
  Unique,
} from "@sequelize/core/decorators-legacy";
import { CourseInstructor } from "@course-instructor/infrastructure/persistence/course-instructor.model";

@Table({ tableName: "course_instructor_identity", timestamps: true })
export class CourseInstructorIdentity extends Model<
  InferAttributes<CourseInstructorIdentity>,
  InferCreationAttributes<CourseInstructorIdentity>
> {
  @Attribute(DataTypes.INTEGER)
  @PrimaryKey
  @AutoIncrement
  declare id: number;

  @Attribute(DataTypes.INTEGER)
  @NotNull
  @Unique
  declare instructorId: number;

  @Attribute(DataTypes.STRING)
  @NotNull
  declare franchiseId: string;

  @Attribute(DataTypes.INTEGER)
  @NotNull
  declare programId: number;

  @Attribute(DataTypes.STRING)
  @Unique
  declare email: string | null;

  @Attribute(DataTypes.STRING)
  @NotNull
  declare password: string;

  @Attribute(DataTypes.STRING)
  declare refreshToken: string | null;

  @Attribute(DataTypes.DATE)
  declare credentialsIssuedAt: Date | null;

  @Attribute(DataTypes.BOOLEAN)
  @Default(true)
  @NotNull
  declare mustChangePassword: boolean;

  @Attribute(DataTypes.BOOLEAN)
  @Default(true)
  @NotNull
  declare isActive: boolean;

  @Attribute(DataTypes.INTEGER)
  declare createdBy: number | null;

  @Attribute(DataTypes.INTEGER)
  declare updatedBy: number | null;

  @BelongsTo(() => CourseInstructor, { foreignKey: "instructorId" })
  declare instructor?: NonAttribute<CourseInstructor | null>;
}
