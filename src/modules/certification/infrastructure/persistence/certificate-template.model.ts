import {
  Model,
  InferAttributes,
  InferCreationAttributes,
  DataTypes,
} from "@sequelize/core";
import type { NonAttribute } from "@sequelize/core";
import {
  Attribute,
  PrimaryKey,
  AutoIncrement,
  BelongsTo,
  NotNull,
  Table,
  Default,
} from "@sequelize/core/decorators-legacy";
import type { Program } from "@academic-catalog/infrastructure/persistence/program.model";

@Table({ tableName: "certificate_template", timestamps: true })
export class CertificateTemplate extends Model<
  InferAttributes<CertificateTemplate>,
  InferCreationAttributes<CertificateTemplate>
> {
  @Attribute(DataTypes.INTEGER)
  @PrimaryKey
  @AutoIncrement
  declare id: number;

  @Attribute(DataTypes.INTEGER)
  @NotNull
  declare programId: number;

  @BelongsTo((s) => s.models.getOrThrow<Program>("Program"), { foreignKey: "programId" })
  declare program?: NonAttribute<Program | null>;

  /** Admin-facing label for this template within the program's pool. */
  @Attribute(DataTypes.STRING)
  @NotNull
  declare name: string;

  @Attribute(DataTypes.STRING)
  @NotNull
  declare templatePdfPath: string;

  @Attribute(DataTypes.STRING)
  @NotNull
  declare certificateTitle: string;

  @Attribute(DataTypes.STRING)
  @NotNull
  declare issuerName: string;

  @Attribute(DataTypes.JSONB)
  @NotNull
  declare fieldCoordinates: Record<string, unknown>;

  @Attribute(DataTypes.TEXT)
  declare additionalText: string | null;

  @Attribute(DataTypes.BOOLEAN)
  @Default(true)
  declare isActive: boolean;

  @Attribute(DataTypes.INTEGER)
  declare createdBy: number | null;

  @Attribute(DataTypes.INTEGER)
  declare updatedBy: number | null;
}
