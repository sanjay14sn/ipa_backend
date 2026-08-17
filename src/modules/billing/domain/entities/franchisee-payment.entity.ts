import {
  PaymentPayerType,
  PaymentRecordStatus,
  PaymentType,
} from "@shared/enums/domain.enums";
import { PaymentAlreadySettledError } from "../../billing.errors";

export interface CapturedPaymentDetails {
  method?: string;
  email?: string;
  contact?: string;
  fee?: number;
  tax?: number;
  bank?: string;
  wallet?: string;
  vpa?: string;
  card?: {
    last4?: string;
    network?: string;
    type?: string;
    issuer?: string;
    international?: boolean;
    emi?: boolean;
  };
  acquirer_data?: Record<string, string>;
}

export interface RefundPaymentDetails {
  id: string;
  status?: string;
  amount?: number;
  reason: string;
  refundedAt?: Date;
}

export interface FranchiseePaymentProps {
  id: number;
  payerType: PaymentPayerType;
  franchiseeId: number | null;
  courseInstructorId: number | null;
  franchiseId: string | null;
  type: PaymentType;
  orderId: number | null;
  agreementId: number | null;
  receivableItemId: number | null;
  razorpayOrderId: string;
  razorpayPaymentId: string | null;
  amount: number;
  currency: string;
  status: PaymentRecordStatus;
  paidAt: Date | null;
  acquirerData: Record<string, unknown> | null;
  method?: string | null;
  bank?: string | null;
  wallet?: string | null;
  vpa?: string | null;
  email?: string | null;
  contact?: string | null;
  fee?: number | null;
  /** @deprecated Razorpay processing-fee tax — kept as a fallback. Use `gatewayFeeTaxAmount`. */
  tax?: number | null;
  /** Razorpay's tax on the gateway processing fee (paise → rupees on capture). */
  gatewayFeeTaxAmount?: number | null;
  /** Goods/services GST (18%) on what the franchisee is paying for. */
  goodsGstAmount?: number | null;
}

export class FranchiseePaymentEntity {
  private constructor(private readonly props: FranchiseePaymentProps) {}

  static reconstitute(props: FranchiseePaymentProps): FranchiseePaymentEntity {
    return new FranchiseePaymentEntity(props);
  }

  get id() {
    return this.props.id;
  }
  get payerType() {
    return this.props.payerType;
  }
  get franchiseeId() {
    return this.props.franchiseeId;
  }
  get courseInstructorId() {
    return this.props.courseInstructorId;
  }
  get franchiseId() {
    return this.props.franchiseId;
  }
  get type() {
    return this.props.type;
  }
  get orderId() {
    return this.props.orderId;
  }
  get agreementId() {
    return this.props.agreementId;
  }
  get receivableItemId() {
    return this.props.receivableItemId;
  }
  get status() {
    return this.props.status;
  }
  get paidAt() {
    return this.props.paidAt;
  }
  get acquirerData() {
    return this.props.acquirerData;
  }
  get amount() {
    return this.props.amount;
  }
  get currency() {
    return this.props.currency;
  }
  get razorpayPaymentId() {
    return this.props.razorpayPaymentId;
  }
  get method() {
    return this.props.method ?? null;
  }
  get bank() {
    return this.props.bank ?? null;
  }
  get wallet() {
    return this.props.wallet ?? null;
  }
  get vpa() {
    return this.props.vpa ?? null;
  }
  get email() {
    return this.props.email ?? null;
  }
  get contact() {
    return this.props.contact ?? null;
  }
  get fee() {
    return this.props.fee ?? null;
  }
  get tax() {
    return this.props.tax ?? null;
  }
  get gatewayFeeTaxAmount() {
    return this.props.gatewayFeeTaxAmount ?? this.props.tax ?? null;
  }
  get goodsGstAmount() {
    return this.props.goodsGstAmount ?? null;
  }

  complete(
    razorpayPaymentId: string,
    details?: CapturedPaymentDetails,
  ): FranchiseePaymentEntity {
    if (this.props.status !== PaymentRecordStatus.Pending) {
      throw new PaymentAlreadySettledError();
    }
    const mergedAcquirerData: Record<string, unknown> = {
      ...(this.props.acquirerData ?? {}),
      ...(details?.acquirer_data
        ? { razorpayAcquirerData: details.acquirer_data }
        : {}),
      ...(details?.card ? { card: details.card } : {}),
    };
    const gatewayFeeTax = details?.tax != null ? details.tax / 100 : null;
    return new FranchiseePaymentEntity({
      ...this.props,
      status: PaymentRecordStatus.Completed,
      razorpayPaymentId,
      paidAt: new Date(),
      method: details?.method ?? null,
      bank: details?.bank ?? null,
      wallet: details?.wallet ?? null,
      vpa: details?.vpa ?? null,
      email: details?.email ?? null,
      contact: details?.contact ?? null,
      fee: details?.fee != null ? details.fee / 100 : null,
      tax: gatewayFeeTax,
      gatewayFeeTaxAmount: gatewayFeeTax,
      // `goodsGstAmount` was stamped at payment-initiation time from the
      // linked Order / ReceivableItem; do not overwrite it here.
      acquirerData: mergedAcquirerData,
    });
  }

  abandon(note: string): FranchiseePaymentEntity {
    if (this.props.status !== PaymentRecordStatus.Pending) {
      return this;
    }
    return new FranchiseePaymentEntity({
      ...this.props,
      status: PaymentRecordStatus.Failed,
      acquirerData: {
        ...(this.props.acquirerData ?? {}),
        clientCancelled: true,
        failureNote: note,
        abandonedAt: new Date().toISOString(),
      },
    });
  }

  markRefunding(idempotencyKey: string): FranchiseePaymentEntity {
    if (this.props.status === PaymentRecordStatus.Refunding) {
      return this;
    }
    if (this.props.status === PaymentRecordStatus.Refunded) {
      return this;
    }
    if (
      this.props.status !== PaymentRecordStatus.Completed &&
      this.props.status !== PaymentRecordStatus.RefundFailed
    ) {
      throw new PaymentAlreadySettledError();
    }
    return new FranchiseePaymentEntity({
      ...this.props,
      status: PaymentRecordStatus.Refunding,
      acquirerData: {
        ...(this.props.acquirerData ?? {}),
        refundIdempotencyKey: idempotencyKey,
        refundingAt: new Date().toISOString(),
      },
    });
  }

  /**
   * The gateway accepted the refund but hasn't settled it yet ('pending' /
   * 'created'): stay `Refunding` and remember the gateway refund id so the
   * webhook / reconciler can finish the transition later.
   */
  recordRefundPending(refundGatewayId: string): FranchiseePaymentEntity {
    if (this.props.status !== PaymentRecordStatus.Refunding) {
      return this;
    }
    return new FranchiseePaymentEntity({
      ...this.props,
      acquirerData: {
        ...(this.props.acquirerData ?? {}),
        refundGatewayId,
        refundPendingAt: new Date().toISOString(),
      },
    });
  }

  /** Recovery-path annotation: why an orphaned order payment is being refunded (F1). */
  recordOrphanRefundReason(reason: string): FranchiseePaymentEntity {
    return new FranchiseePaymentEntity({
      ...this.props,
      acquirerData: {
        ...(this.props.acquirerData ?? {}),
        orphanRefundReason: reason,
        orphanRefundAt: new Date().toISOString(),
      },
    });
  }

  get orphanRecoveryAttempts(): number {
    const raw = (this.props.acquirerData ?? {})["orphanRecoveryAttempts"];
    const n = Number(raw);
    return Number.isFinite(n) && n > 0 ? n : 0;
  }

  /** Bookkeeping for the orphan reconciler: transient recovery failures counted on the row. */
  recordOrphanRecoveryAttempt(error: string): FranchiseePaymentEntity {
    return new FranchiseePaymentEntity({
      ...this.props,
      acquirerData: {
        ...(this.props.acquirerData ?? {}),
        orphanRecoveryAttempts: this.orphanRecoveryAttempts + 1,
        orphanRecoveryLastError: error,
        orphanRecoveryLastAttemptAt: new Date().toISOString(),
      },
    });
  }

  markRefundFailed(error: string): FranchiseePaymentEntity {
    if (this.props.status !== PaymentRecordStatus.Refunding) {
      throw new PaymentAlreadySettledError();
    }
    return new FranchiseePaymentEntity({
      ...this.props,
      status: PaymentRecordStatus.RefundFailed,
      acquirerData: {
        ...(this.props.acquirerData ?? {}),
        refundFailure: { error, failedAt: new Date().toISOString() },
      },
    });
  }

  markRefunded(details: RefundPaymentDetails): FranchiseePaymentEntity {
    if (this.props.status === PaymentRecordStatus.Refunded) {
      return this;
    }
    if (
      this.props.status !== PaymentRecordStatus.Completed &&
      this.props.status !== PaymentRecordStatus.Refunding
    ) {
      throw new PaymentAlreadySettledError();
    }
    return new FranchiseePaymentEntity({
      ...this.props,
      status: PaymentRecordStatus.Refunded,
      acquirerData: {
        ...(this.props.acquirerData ?? {}),
        refund: {
          id: details.id,
          status: details.status ?? null,
          amount: details.amount ?? null,
          reason: details.reason,
          refundedAt: (details.refundedAt ?? new Date()).toISOString(),
        },
      },
    });
  }

  toCompletionPatch(): Record<string, unknown> {
    return {
      status: this.props.status,
      razorpayPaymentId: this.props.razorpayPaymentId,
      paidAt: this.props.paidAt,
      method: this.props.method ?? null,
      bank: this.props.bank ?? null,
      wallet: this.props.wallet ?? null,
      vpa: this.props.vpa ?? null,
      email: this.props.email ?? null,
      contact: this.props.contact ?? null,
      fee: this.props.fee ?? null,
      tax: this.props.tax ?? null,
      gatewayFeeTaxAmount: this.props.gatewayFeeTaxAmount ?? null,
      acquirerData: this.props.acquirerData,
    };
  }

  toAbandonPatch(): Record<string, unknown> {
    return {
      status: this.props.status,
      acquirerData: this.props.acquirerData,
    };
  }

  toRefundingPatch(): Record<string, unknown> {
    return {
      status: this.props.status,
      acquirerData: this.props.acquirerData,
    };
  }

  toRefundPatch(): Record<string, unknown> {
    return {
      status: this.props.status,
      acquirerData: this.props.acquirerData,
    };
  }

  /** Patch for pure acquirerData annotations (no status transition). */
  toAcquirerDataPatch(): Record<string, unknown> {
    return {
      acquirerData: this.props.acquirerData,
    };
  }
}
