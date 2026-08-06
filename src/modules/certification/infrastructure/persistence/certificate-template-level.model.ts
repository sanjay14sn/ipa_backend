import {
  DataTypes,
  InferAttributes,
  InferCreationAttributes,
  Model,
} from "@sequelize/core";
import type { NonAttribute } from "@sequelize/core";
import {
  Attribute,
  AutoIncrement,
  BelongsTo,
  NotNull,
  PrimaryKey,
  Table,
} from "@sequelize/core/decorators-legacy";
import type { Level } from "@academic-catalog/infrastructure/persistence/level.model";
import { CertificateTemplate } from "./certificate-template.model";

/**
 * Join table attaching certificate templates (the per-program pool) to levels,
 * many-to-many. Mirrors `inventory_level_templates` (materials → level). Every
 * template attached to a level is issued when a student completes that level.
 */
@Table({ tableName: "certificate_template_levels", timestamps: true })
export class CertificateTemplateLevel extends Model<
  InferAttributes<CertificateTemplateLevel>,
  InferCreationAttributes<CertificateTemplateLevel>
> {
  @Attribute(DataTypes.INTEGER)
  @PrimaryKey
  @AutoIncrement
  declare id: number;

  @Attribute(DataTypes.INTEGER)
  @NotNull
  declare levelId: number;

  @Attribute(DataTypes.INTEGER)
  @NotNull
  declare certificateTemplateId: number;

  @Attribute(DataTypes.INTEGER)
  declare displayOrder: number | null;

  @Attribute(DataTypes.INTEGER)
  declare createdBy: number | null;

  @BelongsTo((s) => s.models.getOrThrow<Level>("Level"), { foreignKey: "levelId" })
  declare level?: NonAttribute<Level | null>;

  @BelongsTo(() => CertificateTemplate, { foreignKey: "certificateTemplateId" })
  declare template?: NonAttribute<CertificateTemplate | null>;
}
