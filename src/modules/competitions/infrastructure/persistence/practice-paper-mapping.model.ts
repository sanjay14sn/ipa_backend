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

export interface SubMappingItem {
  name: string;
  minAge?: number | null;
  maxAge?: number | null;
}

@Table({ tableName: "practice_paper_mappings", timestamps: true })
export class PracticePaperMapping extends Model<
  InferAttributes<PracticePaperMapping>,
  InferCreationAttributes<PracticePaperMapping>
> {
  @Attribute(DataTypes.INTEGER)
  @PrimaryKey
  @AutoIncrement
  declare id: number;

  @Attribute(DataTypes.STRING)
  @NotNull
  declare paper: string;

  @Attribute(DataTypes.STRING)
  @Default("Abacus")
  declare program: string;

  @Attribute(DataTypes.STRING)
  @NotNull
  declare stream: string;

  @Attribute(DataTypes.STRING)
  @NotNull
  declare level: string;

  @Attribute(DataTypes.STRING)
  declare ageGroup: string | null;

  @Attribute(DataTypes.INTEGER)
  declare minAge: number | null;

  @Attribute(DataTypes.INTEGER)
  declare maxAge: number | null;

  @Attribute(DataTypes.JSONB)
  @Default([])
  declare subMappings: SubMappingItem[];

  @Attribute(DataTypes.INTEGER)
  declare month: number | null;

  /** How students match this mapping: currently at level vs completed that level. */
  @Attribute(DataTypes.STRING)
  @Default("completed_level")
  declare levelMatchMode: "at_level" | "completed_level";

  @Attribute(DataTypes.JSONB)
  @Default([])
  declare questions: Array<{ qNo: number; rows: string[]; answer: number }>;

  @Attribute(DataTypes.JSONB)
  declare rules: any | null;

  declare createdAt: Date;
  declare updatedAt: Date;
}
