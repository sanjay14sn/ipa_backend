import {
  Model,
  InferAttributes,
  InferCreationAttributes,
  DataTypes,
  CreationOptional,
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
import { AgreementSignatoryRole } from "@shared/enums/domain.enums";
import type { Agreement } from "./agreement.model";

/**
 * One party on an agreement (child of the Agreement aggregate — persisted only
 * through AgreementRepository). Snake_case columns via `underscored`
 * (convention for new tables; precedent: agreement_signature_audit).
 * UNIQUE (agreement_id, role); sign_order 0 = pre-signed facsimile.
 */
@Table({
  tableName: "agreement_signatories",
  underscored: true,
  timestamps: true,
  createdAt: "created_at",
  updatedAt: "updated_at",
})
export class AgreementSignatory extends Model<
  InferAttributes<AgreementSignatory>,
  InferCreationAttributes<AgreementSignatory>
> {
  @Attribute(DataTypes.INTEGER)
  @PrimaryKey
  @AutoIncrement
  declare id: CreationOptional<number>;

  @Attribute({ type: DataTypes.INTEGER, columnName: "agreement_id" })
  @NotNull
  declare agreementId: number;

  @BelongsTo((s) => s.models.getOrThrow<Agreement>("Agreement"), {
    foreignKey: "agreementId",
  })
  declare agreement?: NonAttribute<Agreement | null>;

  @Attribute(DataTypes.STRING(24))
  @NotNull
  declare role: AgreementSignatoryRole;

  @Attribute({ type: DataTypes.INTEGER, columnName: "signer_id" })
  declare signerId: number | null;

  @Attribute({ type: DataTypes.INTEGER, columnName: "sign_order" })
  @NotNull
  @Default(1)
  declare signOrder: CreationOptional<number>;

  @Attribute({ type: DataTypes.DATE, columnName: "signed_at" })
  declare signedAt: Date | null;

  @Attribute({ type: DataTypes.STRING(512), columnName: "signature_path" })
  declare signaturePath: string | null;

  @Attribute({ type: DataTypes.STRING(16), columnName: "signature_method" })
  declare signatureMethod: "drawn" | "typed" | null;

  @Attribute({ type: DataTypes.STRING(32), columnName: "consent_version" })
  declare consentVersion: string | null;

  @Attribute({ type: DataTypes.STRING(64), columnName: "ip_address" })
  declare ipAddress: string | null;

  @Attribute({ type: DataTypes.STRING(512), columnName: "user_agent" })
  declare userAgent: string | null;

  @Attribute({
    type: DataTypes.INTEGER,
    columnName: "inherited_from_agreement_id",
  })
  declare inheritedFromAgreementId: number | null;
}
