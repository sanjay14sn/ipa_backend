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
  Table,
  Default,
} from "@sequelize/core/decorators-legacy";
import {
  PaymentPayerType,
  PaymentType,
  PaymentRecordStatus,
} from "@shared/enums/domain.enums";
import { Franchisee } from "@partner-identity/infrastructure/persistence/franchisee.model";
import { Franchise } from "@franchise-network/infrastructure/persistence/franchise.model";
import { OrderRecord } from "@order-management/infrastructure/persistence/order.model";
import type { Agreement } from "@contracting/infrastructure/persistence/agreement.model";
import { ReceivableItem } from "@receivables/infrastructure/persistence/receivable-item.model";
import { CourseInstructor } from "@course-instructor/infrastructure/persistence/course-instructor.model";

@Table({ tableName: "franchisee_payments", timestamps: true })
export class FranchiseePayment extends Model<
  InferAttributes<FranchiseePayment>,
  InferCreationAttributes<FranchiseePayment>
> {
  @Attribute(DataTypes.INTEGER)
  @PrimaryKey
  @AutoIncrement
  declare id: number;

  @Attribute(DataTypes.INTEGER)
  declare franchiseeId: number | null;

  @Attribute(DataTypes.STRING)
  @Default(PaymentPayerType.FRANCHISEE)
  @NotNull
  declare payerType: PaymentPayerType;

  @BelongsTo(() => Franchisee, { foreignKey: "franchiseeId" })
  declare franchisee?: NonAttribute<Franchisee | null>;

  @Attribute(DataTypes.INTEGER)
  declare courseInstructorId: number | null;

  @BelongsTo(() => CourseInstructor, { foreignKey: "courseInstructorId" })
  declare courseInstructor?: NonAttribute<CourseInstructor | null>;

  @Attribute(DataTypes.STRING)
  declare franchiseId: string | null;

  @BelongsTo(() => Franchise, { foreignKey: "franchiseId" })
  declare franchise?: NonAttribute<Franchise | null>;

  @Attribute(DataTypes.STRING)
  @NotNull
  declare type: PaymentType;

  @Attribute(DataTypes.INTEGER)
  declare orderId: number | null;

  @BelongsTo(() => OrderRecord, { foreignKey: "orderId" })
  declare order?: NonAttribute<OrderRecord | null>;

  @Attribute(DataTypes.INTEGER)
  declare agreementId: number | null;

  @BelongsTo(
    () =>
      require("../../../contracting/infrastructure/persistence/agreement.model")
        .Agreement,
    { foreignKey: "agreementId" },
  )
  declare agreement?: NonAttribute<Agreement | null>;

  @Attribute(DataTypes.INTEGER)
  declare receivableItemId: number | null;

  @BelongsTo(() => ReceivableItem, { foreignKey: "receivableItemId" })
  declare receivableItem?: NonAttribute<ReceivableItem | null>;

  @Attribute(DataTypes.STRING)
  @NotNull
  declare razorpayOrderId: string;

  @Attribute(DataTypes.STRING)
  declare razorpayPaymentId: string | null;

  @Attribute(DataTypes.DECIMAL(10, 2))
  @NotNull
  declare amount: number;

  @Attribute(DataTypes.STRING)
  @Default("INR")
  declare currency: string;

  @Attribute(DataTypes.STRING)
  @Default(PaymentRecordStatus.Pending)
  declare status: PaymentRecordStatus;

  @Attribute(DataTypes.STRING)
  declare method: string | null;

  @Attribute(DataTypes.STRING)
  declare bank: string | null;

  @Attribute(DataTypes.STRING)
  declare wallet: string | null;

  @Attribute(DataTypes.STRING)
  declare vpa: string | null;

  @Attribute(DataTypes.STRING)
  declare email: string | null;

  @Attribute(DataTypes.STRING)
  declare contact: string | null;

  @Attribute(DataTypes.DECIMAL(10, 2))
  declare fee: number | null;

  /**
   * @deprecated Use `gatewayFeeTaxAmount` for Razorpay processing-fee tax,
   * or `goodsGstAmount` for the GST charged on the goods/services. The
   * column is retained for one release while readers migrate.
   */
  @Attribute(DataTypes.DECIMAL(10, 2))
  declare tax: number | null;

  /** Razorpay's tax on the gateway processing fee (paise → rupees on capture). */
  @Attribute(DataTypes.DECIMAL(10, 2))
  declare gatewayFeeTaxAmount: number | null;

  /** GST (18%) on the goods/services the franchisee is paying for. */
  @Attribute(DataTypes.DECIMAL(10, 2))
  declare goodsGstAmount: number | null;

  @Attribute(DataTypes.JSONB)
  declare acquirerData: Record<string, unknown> | null;

  @Attribute(DataTypes.DATE)
  declare paidAt: Date | null;

  declare createdAt: Date;
  declare updatedAt: Date;
}
