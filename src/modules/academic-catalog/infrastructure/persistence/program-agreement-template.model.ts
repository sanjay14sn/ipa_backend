import {
  Model,
  InferAttributes,
  InferCreationAttributes,
  DataTypes,
} from "@sequelize/core";
import {
  Attribute,
  PrimaryKey,
  AutoIncrement,
  NotNull,
  Table,
  Default,
  Index,
} from "@sequelize/core/decorators-legacy";
import type {
  AgreementContent,
  AgreementTemplateKind,
} from "@shared/types/agreement-content";

/**
 * Versioned per-program agreement template. `programId = null` rows are the
 * global default templates (seeded from the source documents) used as a
 * fallback for programs that have not been individually edited. The current
 * version per (programId, kind) is the row with `isCurrent = true`.
 */
@Table({ tableName: "program_agreement_template", timestamps: true })
export class ProgramAgreementTemplate extends Model<
  InferAttributes<ProgramAgreementTemplate>,
  InferCreationAttributes<ProgramAgreementTemplate>
> {
  @Attribute(DataTypes.INTEGER)
  @PrimaryKey
  @AutoIncrement
  declare id: number;

  @Attribute(DataTypes.INTEGER)
  @Index
  declare programId: number | null;

  @Attribute(DataTypes.STRING)
  @NotNull
  declare kind: AgreementTemplateKind;

  @Attribute(DataTypes.INTEGER)
  @NotNull
  @Default(1)
  declare version: number;

  @Attribute(DataTypes.JSONB)
  @NotNull
  declare content: AgreementContent;

  @Attribute(DataTypes.BOOLEAN)
  @NotNull
  @Default(true)
  declare isCurrent: boolean;

  @Attribute(DataTypes.INTEGER)
  declare createdBy: number | null;

  @Attribute(DataTypes.INTEGER)
  declare updatedBy: number | null;
}
