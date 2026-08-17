import {
  Model,
  InferAttributes,
  InferCreationAttributes,
  DataTypes,
} from "@sequelize/core";
import type { NonAttribute } from "@sequelize/core";
import type { ToursCompleted } from "@shared/types/tour-state";
import {
  Attribute,
  PrimaryKey,
  AutoIncrement,
  BelongsTo,
  Default,
  HasMany,
  NotNull,
  Unique,
  Table,
} from "@sequelize/core/decorators-legacy";
import { CiStatus } from "../../../../shared-kernel/enums/domain.enums";
import type { Franchise } from "@franchise-network/infrastructure/persistence/franchise.model";
import type { Program } from "@academic-catalog/infrastructure/persistence/program.model";
import type { CITraining } from "@ci-training/infrastructure/persistence/ci-training.model";
import type { CourseInstructorFranchise } from "./course-instructor-franchise.model";

@Table({ tableName: "course_instructor", timestamps: true })
export class CourseInstructor extends Model<
  InferAttributes<CourseInstructor>,
  InferCreationAttributes<CourseInstructor>
> {
  @Attribute(DataTypes.INTEGER)
  @PrimaryKey
  @AutoIncrement
  declare id: number;

  @Attribute(DataTypes.STRING)
  @NotNull
  @Unique
  declare instructorCode: string;

  @Attribute(DataTypes.STRING)
  declare programCode: string | null;

  @Attribute(DataTypes.STRING)
  declare stateCode: string | null;

  @Attribute(DataTypes.INTEGER)
  declare rollSeq: number | null;

  @Attribute(DataTypes.STRING)
  @NotNull
  declare franchiseId: string;

  @Attribute(DataTypes.INTEGER)
  @NotNull
  declare programId: number;

  @Attribute(DataTypes.STRING)
  @NotNull
  declare name: string;

  @Attribute(DataTypes.DATEONLY)
  @NotNull
  declare dob: string;

  @Attribute(DataTypes.STRING)
  declare bloodGroup: string | null;

  @Attribute(DataTypes.STRING)
  declare address: string | null;

  @Attribute(DataTypes.STRING)
  declare city: string | null;

  @Attribute(DataTypes.STRING)
  declare phone: string | null;

  @Attribute(DataTypes.STRING)
  declare email: string | null;

  @Attribute(DataTypes.STRING)
  declare education: string | null;

  @Attribute(DataTypes.STRING)
  declare occupation: string | null;

  @Attribute(DataTypes.STRING)
  declare reference: string | null;

  @Attribute(DataTypes.STRING)
  declare password: string | null;

  @Attribute(DataTypes.BOOLEAN)
  @Default(true)
  @NotNull
  declare isActive: boolean;

  @Attribute(DataTypes.DATE)
  declare credentialsIssuedAt: Date | null;

  @Attribute(DataTypes.STRING)
  @NotNull
  declare status: CiStatus;

  @Attribute(DataTypes.INTEGER)
  declare createdBy: number | null;

  @Attribute(DataTypes.INTEGER)
  declare updatedBy: number | null;

  @Attribute(DataTypes.STRING)
  declare ciSignature: string | null;

  /** uploads/-relative path of the profile photo; NULL = initials monogram. */
  @Attribute(DataTypes.STRING)
  declare photoPath: string | null;

  /** Guided-tour completion state: tourKey → { version, completedAt }. */
  @Attribute(DataTypes.JSONB)
  @NotNull
  @Default({})
  declare toursCompleted: ToursCompleted;

  @BelongsTo((s) => s.models.getOrThrow<Franchise>("Franchise"), { foreignKey: "franchiseId" })
  declare franchise?: NonAttribute<Franchise | null>;

  @BelongsTo((s) => s.models.getOrThrow<Program>("Program"), { foreignKey: "programId" })
  declare program?: NonAttribute<Program | null>;

  @HasMany((s) => s.models.getOrThrow<CITraining>("CITraining"), { foreignKey: "instructorId" })
  declare trainings?: NonAttribute<CITraining[]>;

  /** Multi-franchise membership rows (handler's own row included). */
  @HasMany(
    (s) =>
      s.models.getOrThrow<CourseInstructorFranchise>(
        "CourseInstructorFranchise",
      ),
    { foreignKey: "instructorId" },
  )
  declare franchiseMemberships?: NonAttribute<CourseInstructorFranchise[]>;
}
