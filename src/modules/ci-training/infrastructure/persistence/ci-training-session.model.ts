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
  HasMany,
  NotNull,
  PrimaryKey,
  Table,
} from "@sequelize/core/decorators-legacy";
import type { CITrainingLevel } from "@academic-catalog/infrastructure/persistence/ci-training-level.model";
import { CITrainingAssignment } from "./ci-training-assignment.model";

@Table({
  tableName: "ci_training_sessions",
  timestamps: true,
  indexes: [
    {
      name: "idx_ci_training_sessions_level_region_date",
      fields: ["trainingLevelId", "region", "sessionDate"],
    },
  ],
})
export class CITrainingSession extends Model<
  InferAttributes<CITrainingSession>,
  InferCreationAttributes<CITrainingSession>
> {
  @Attribute(DataTypes.INTEGER)
  @PrimaryKey
  @AutoIncrement
  declare id: number;

  @Attribute(DataTypes.INTEGER)
  @NotNull
  declare trainingLevelId: number;

  @Attribute(DataTypes.STRING)
  @NotNull
  declare region: string;

  @Attribute(DataTypes.DATEONLY)
  @NotNull
  declare sessionDate: string;

  @Attribute(DataTypes.TEXT)
  declare notes: string | null;

  @Attribute(DataTypes.BOOLEAN)
  @Default(true)
  declare isActive: boolean;

  @Attribute(DataTypes.STRING)
  @Default("OPEN")
  @NotNull
  declare status: "OPEN" | "COMPLETED";

  @Attribute(DataTypes.INTEGER)
  declare createdBy: number | null;

  @Attribute(DataTypes.INTEGER)
  declare updatedBy: number | null;

  @BelongsTo((s) => s.models.getOrThrow<CITrainingLevel>("CITrainingLevel"), { foreignKey: "trainingLevelId" })
  declare trainingLevel?: NonAttribute<CITrainingLevel | null>;

  @HasMany(() => CITrainingAssignment, { foreignKey: "sessionId" })
  declare assignments?: NonAttribute<CITrainingAssignment[]>;
}
