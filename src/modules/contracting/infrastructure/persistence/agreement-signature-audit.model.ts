import {
  Model,
  InferAttributes,
  InferCreationAttributes,
  DataTypes,
} from "@sequelize/core";
import type { CreationOptional } from "@sequelize/core";
import {
  Attribute,
  PrimaryKey,
  AutoIncrement,
  NotNull,
  Table,
  Default,
} from "@sequelize/core/decorators-legacy";

export type AgreementKind = "franchisee_agreement" | "ci_agreement";
export type SignerKind = "franchisee" | "course_instructor";
export type SignatureMethod = "drawn" | "typed";

/**
 * Tamper-evident audit row written once per signing ceremony. See migration
 * `20260525120000-create-agreement-signature-audit.sql`.
 */
@Table({
  tableName: "agreement_signature_audit",
  timestamps: true,
  createdAt: "created_at",
  updatedAt: false,
  underscored: true,
})
export class AgreementSignatureAudit extends Model<
  InferAttributes<AgreementSignatureAudit>,
  InferCreationAttributes<AgreementSignatureAudit>
> {
  @Attribute(DataTypes.INTEGER)
  @PrimaryKey
  @AutoIncrement
  declare id: CreationOptional<number>;

  @Attribute({ type: DataTypes.STRING(32), columnName: "agreement_kind" })
  @NotNull
  declare agreementKind: AgreementKind;

  @Attribute({ type: DataTypes.INTEGER, columnName: "agreement_id" })
  @NotNull
  declare agreementId: number;

  @Attribute({ type: DataTypes.STRING(32), columnName: "signer_kind" })
  @NotNull
  declare signerKind: SignerKind;

  @Attribute({ type: DataTypes.INTEGER, columnName: "signer_id" })
  @NotNull
  declare signerId: number;

  @Attribute({ type: DataTypes.STRING(255), columnName: "signature_path" })
  @NotNull
  declare signaturePath: string;

  @Attribute({ type: DataTypes.STRING(16), columnName: "signature_method" })
  declare signatureMethod: SignatureMethod | null;

  @Attribute({ type: DataTypes.STRING(32), columnName: "consent_version" })
  declare consentVersion: string | null;

  @Attribute({ type: DataTypes.STRING(64), columnName: "ip_address" })
  declare ipAddress: string | null;

  @Attribute({ type: DataTypes.STRING(512), columnName: "user_agent" })
  declare userAgent: string | null;

  @Attribute({ type: DataTypes.CHAR(64), columnName: "document_hash_before" })
  declare documentHashBefore: string | null;

  @Attribute({ type: DataTypes.CHAR(64), columnName: "document_hash_after" })
  declare documentHashAfter: string | null;

  @Attribute({ type: DataTypes.DATE, columnName: "signed_at" })
  @NotNull
  @Default(DataTypes.NOW)
  declare signedAt: CreationOptional<Date>;

  declare created_at: CreationOptional<Date>;
}
