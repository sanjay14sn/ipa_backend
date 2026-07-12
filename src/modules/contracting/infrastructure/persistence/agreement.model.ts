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
  HasMany,
  NotNull,
  Unique,
  Table,
  Default,
} from "@sequelize/core/decorators-legacy";
import {
  AgreementKind,
  AgreementOrigin,
  AgreementStatus,
} from "@shared/enums/domain.enums";
import type { Franchise } from "@franchise-network/infrastructure/persistence/franchise.model";
import type { Franchisee } from "@partner-identity/infrastructure/persistence/franchisee.model";
import type { Program } from "@academic-catalog/infrastructure/persistence/program.model";
import type { ReceivablePlan } from "@receivables/infrastructure/persistence/receivable-plan.model";
import { CourseInstructor } from "@course-instructor/infrastructure/persistence/course-instructor.model";
import type { AgreementSignatory } from "./agreement-signatory.model";

/**
 * The unified agreements table — franchise, program AND CI agreements
 * (migration 20260712120100). One live row per (franchise, program) scope and
 * one live CI row per instructor are enforced by partial unique indexes
 * (20260712120200). Commercial terms live in the `terms` jsonb snapshot;
 * signing state lives in agreement_signatories.
 */
@Table({ tableName: "agreements", timestamps: true })
export class Agreement extends Model<
  InferAttributes<Agreement>,
  InferCreationAttributes<Agreement>
> {
  @Attribute(DataTypes.INTEGER)
  @PrimaryKey
  @AutoIncrement
  declare id: number;

  @Attribute(DataTypes.STRING(16))
  @NotNull
  declare kind: AgreementKind;

  @Attribute(DataTypes.STRING(16))
  @NotNull
  @Default(AgreementOrigin.NEW)
  declare origin: AgreementOrigin;

  @Attribute(DataTypes.STRING)
  @NotNull
  @Default(AgreementStatus.Draft)
  declare status: AgreementStatus;

  @Attribute(DataTypes.STRING)
  @NotNull
  declare franchiseId: string;

  @BelongsTo(
    () =>
      require("../../../franchise-network/infrastructure/persistence/franchise.model")
        .Franchise,
    { foreignKey: "franchiseId" },
  )
  declare franchise?: NonAttribute<Franchise | null>;

  @Attribute(DataTypes.INTEGER)
  @NotNull
  declare franchiseeId: number;

  @BelongsTo(
    () =>
      require("../../../partner-identity/infrastructure/persistence/franchisee.model")
        .Franchisee,
    { foreignKey: "franchiseeId" },
  )
  declare franchisee?: NonAttribute<Franchisee | null>;

  /** Program scope; required for PROGRAM/CI kinds (DB CHECK). */
  @Attribute(DataTypes.INTEGER)
  declare programId: number | null;

  @BelongsTo(
    () =>
      require("../../../academic-catalog/infrastructure/persistence/program.model")
        .Program,
    { foreignKey: "programId" },
  )
  declare program?: NonAttribute<Program | null>;

  /** Present exactly when kind=CI (DB CHECK chk_agreements_ci_pointer). */
  @Attribute(DataTypes.INTEGER)
  declare courseInstructorId: number | null;

  @BelongsTo(() => CourseInstructor, { foreignKey: "courseInstructorId" })
  declare courseInstructor?: NonAttribute<CourseInstructor | null>;

  /** Predecessor agreement this row replaces (renewal / supersession chain). */
  @Attribute(DataTypes.INTEGER)
  declare supersedesId: number | null;

  @Attribute(DataTypes.STRING)
  @NotNull
  declare title: string;

  @Attribute(DataTypes.TEXT)
  declare notes: string | null;

  /**
   * Commercial terms snapshot, typed per kind (see
   * domain/value-objects/agreement-terms.ts). Frozen at approval/issuance;
   * receivable plans, order pricing and Schedule-B derive from it.
   */
  @Attribute(DataTypes.JSONB)
  @NotNull
  declare terms: Record<string, unknown>;

  @Attribute(DataTypes.INTEGER)
  declare tenure: number | null;

  /** When the agreement entered force (ACTIVE). */
  @Attribute(DataTypes.DATE)
  declare activatedAt: Date | null;

  /** Derived at the fully-signed moment: signedAt + tenure months. */
  @Attribute(DataTypes.DATE)
  declare expiresAt: Date | null;

  /** Order id of the one-time free franchise kit dispatch; null = not yet dispatched. */
  @Attribute(DataTypes.INTEGER)
  declare franchiseKitOrderId: number | null;

  @Attribute(DataTypes.BOOLEAN)
  @NotNull
  @Default(false)
  declare materialsDispatched: boolean;

  @Attribute(DataTypes.DATE)
  declare materialsDispatchedAt: Date | null;

  @Attribute(DataTypes.JSONB)
  declare metadata: Record<string, unknown> | null;

  /** Locked at creation: the template VERSION row this agreement's document renders from. */
  @Attribute(DataTypes.INTEGER)
  declare contentTemplateId: number | null;

  @Attribute(DataTypes.STRING)
  @Unique
  declare referenceCode: string | null;

  /**
   * Repo-relative path (under `uploads/`) of the PDF rendered once at the
   * fully-signed moment — the canonical signed artifact whose SHA-256 is
   * recorded on the signature audit. Written asynchronously by the
   * AGREEMENT_SIGNED listener via a dedicated repository method.
   */
  @Attribute(DataTypes.STRING(512))
  declare signedPdfPath: string | null;

  @Attribute(DataTypes.INTEGER)
  declare createdBy: number | null;

  @Attribute(DataTypes.INTEGER)
  declare updatedBy: number | null;

  @HasMany(() => require("./agreement-signatory.model").AgreementSignatory, {
    foreignKey: "agreementId",
  })
  declare signatories?: NonAttribute<AgreementSignatory[]>;

  /** Loaded via eager include or `ReceivablePlan` BelongsTo; no parent @HasOne to avoid ESM/bootstrap cycles with Bun. */
  declare receivablePlan?: NonAttribute<ReceivablePlan | null>;
}
