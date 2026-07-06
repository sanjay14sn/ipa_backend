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
  Unique,
  Table,
  Default,
} from "@sequelize/core/decorators-legacy";
import { AgreementStatus, AgreementType } from "@shared/enums/domain.enums";
import type { Franchise } from "@franchise-network/infrastructure/persistence/franchise.model";
import type { Franchisee } from "@partner-identity/infrastructure/persistence/franchisee.model";
import type { Program } from "@academic-catalog/infrastructure/persistence/program.model";
import type { FranchiseePayment } from "@billing/infrastructure/persistence/franchisee-payment.model";
import type { ReceivablePlan } from "@receivables/infrastructure/persistence/receivable-plan.model";
import { CourseInstructor } from "@course-instructor/infrastructure/persistence/course-instructor.model";

/** DB table per migrations/scripts (e.g. `001_agreements_payroll_drop_legacy.sql`). */
@Table({ tableName: "agreements", timestamps: true })
export class Agreement extends Model<
  InferAttributes<Agreement>,
  InferCreationAttributes<Agreement>
> {
  @Attribute(DataTypes.INTEGER)
  @PrimaryKey
  @AutoIncrement
  declare id: number;

  @Attribute(DataTypes.STRING)
  @NotNull
  declare type: AgreementType;

  @Attribute(DataTypes.STRING)
  @Default(AgreementStatus.Draft)
  declare status: AgreementStatus;

  /**
   * True once the franchisee has applied a signature (either via the
   * "Use existing signature" button — reusing `franchisee.franchiseeSignature`
   * — or by uploading a new one). Independent of `status`: an agreement can
   * be `signed=true, status=Approved` while awaiting payment, and only
   * becomes `Valid` once payment is also linked. See migration
   * `20260522120000-agreement-add-signed-flag.sql`.
   */
  @Attribute(DataTypes.BOOLEAN)
  @NotNull
  @Default(false)
  declare signed: boolean;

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

  /** Single program this agreement covers (many agreements â†’ one program each). */
  @Attribute(DataTypes.INTEGER)
  declare programId: number | null;

  @BelongsTo(
    () =>
      require("../../../academic-catalog/infrastructure/persistence/program.model")
        .Program,
    { foreignKey: "programId" },
  )
  declare program?: NonAttribute<Program | null>;

  @Attribute(DataTypes.INTEGER)
  declare paymentId: number | null;

  @BelongsTo(
    () =>
      require("../../../billing/infrastructure/persistence/franchisee-payment.model")
        .FranchiseePayment,
    { foreignKey: "paymentId" },
  )
  declare payment?: NonAttribute<FranchiseePayment | null>;

  @Attribute(DataTypes.STRING)
  @NotNull
  declare title: string;

  @Attribute(DataTypes.TEXT)
  declare notes: string | null;

  @Attribute(DataTypes.INTEGER)
  declare tenure: number | null;

  @Attribute(DataTypes.DATE)
  declare expiresAt: Date | null;

  /** Financial terms (formerly franchise_payroll); snapshotted on this agreement row. */
  @Attribute(DataTypes.DECIMAL(10, 2))
  declare franchiseFee: number | null;

  @Attribute(DataTypes.DECIMAL(10, 2))
  declare monthlyFee: number | null;

  @Attribute(DataTypes.DECIMAL(10, 2))
  declare materialCost: number | null;

  @Attribute(DataTypes.DECIMAL(10, 2))
  declare kitCost: number | null;

  @Attribute(DataTypes.DECIMAL(10, 2))
  declare royalty: number | null;

  @Attribute(DataTypes.DECIMAL(10, 2))
  declare ciShare: number | null;

  @Attribute(DataTypes.DECIMAL(10, 2))
  declare franchiseShare: number | null;

  @Attribute(DataTypes.BOOLEAN)
  declare gstFranchiseFee: boolean | null;

  @Attribute(DataTypes.BOOLEAN)
  declare gstRoyalty: boolean | null;

  @Attribute(DataTypes.BOOLEAN)
  declare gstMaterialCost: boolean | null;

  @Attribute(DataTypes.BOOLEAN)
  declare installment: boolean | null;

  /** Order id of the one-time free franchise kit dispatch; null = not yet dispatched. */
  @Attribute(DataTypes.INTEGER)
  declare franchiseKitOrderId: number | null;

  /**
   * Readable "franchise kit dispatched" tag (mirrors the students'/CIs'
   * `materialsOrdered` flag). false until the admin performs the first free
   * kit dispatch (set atomically with `franchiseKitOrderId`) or the admin
   * marks an onboarded existing franchise as already dispatched. Once true,
   * the franchisee may re-order franchise-kit items themselves.
   */
  @Attribute(DataTypes.BOOLEAN)
  @NotNull
  @Default(false)
  declare materialsDispatched: boolean;

  /** When the franchise kit was dispatched through the system; null otherwise. */
  @Attribute(DataTypes.DATE)
  declare materialsDispatchedAt: Date | null;

  @Attribute(DataTypes.JSONB)
  declare metadata: Record<string, unknown> | null;

  /** Locked at creation: the program template VERSION row this agreement's document renders from. */
  @Attribute(DataTypes.INTEGER)
  declare contentTemplateId: number | null;

  @Attribute(DataTypes.STRING)
  @Unique
  declare referenceCode: string | null;

  @Attribute(DataTypes.INTEGER)
  declare courseInstructorId: number | null;

  @BelongsTo(() => CourseInstructor, { foreignKey: "courseInstructorId" })
  declare courseInstructor?: NonAttribute<CourseInstructor | null>;

  @Attribute(DataTypes.DATE)
  declare franchiseeSignedAt: Date | null;

  /**
   * Repo-relative path (under `uploads/`) of the Schedule-B PDF rendered once
   * at signing time — the canonical signed artifact whose SHA-256 is recorded
   * on the signature audit. NULL until signed (and for agreements signed
   * before PDFs were persisted). See migration
   * `20260706120000-agreement-add-signed-pdf-path.sql`.
   */
  @Attribute(DataTypes.STRING(512))
  declare signedPdfPath: string | null;

  @Attribute(DataTypes.DATE)
  declare dateOfSigning: Date | null;

  @Attribute(DataTypes.INTEGER)
  declare createdBy: number | null;

  @Attribute(DataTypes.INTEGER)
  declare updatedBy: number | null;

  /** Loaded via eager include or `ReceivablePlan` BelongsTo; no parent @HasOne to avoid ESM/bootstrap cycles with Bun. */
  declare receivablePlan?: NonAttribute<ReceivablePlan | null>;
}
