import { Injectable, Logger, Inject } from "@nestjs/common";
import { Transaction } from "@sequelize/core";
import { TransactionService } from "@infra/database/transaction.service";
import { FranchiseePaymentRepository } from "../../infrastructure/repositories/franchisee-payment.repository";
import { RazorpayGateway } from "../../infrastructure/gateways/razorpay.gateway";
import {
  AgreementKind,
  AgreementOrigin,
  AgreementStatus,
  PaymentPayerType,
  PaymentRecordStatus,
  PaymentType,
} from "@shared/enums/domain.enums";
import { ErrorException } from "@shared/errors/error-exception";
import {
  InitiateAgreementPaymentInput,
  InitiatePaymentInput,
  InitiateReceivableItemPaymentInput,
  ReportPaymentAbandonedInput,
  VerifyOrderPaymentInput,
} from "../dto/payment-service.inputs";
import { FranchiseePaymentMapper } from "../../infrastructure/mappers/franchisee-payment.mapper";
import {
  BillingPaymentRefundedEvent,
  PaymentAbandonedEvent,
  PaymentCapturedEvent,
} from "@shared/events/domain-events.classes";
import { BillingEventEmitter } from "../../events/billing.emitter";
import { CONTRACTING_READER, type ContractingReader } from "@contracting/index-contracts";
import {
  RECEIVABLES_READER,
  type ReceivablesReader,
} from "@receivables/index-contracts";
import { applyGstToFranchiseFee } from "@shared/money/gst.util";
import type { FranchiseePayment } from "../../infrastructure/persistence/franchisee-payment.model";
import {
  AgreementFeeAlreadyRecordedError,
  AgreementFeeOnInstallmentPlanError,
  AgreementHasNoPayableFeeError,
  AgreementNotFoundForPaymentError,
  ManualPaymentDateInFutureError,
  UnsupportedAgreementKindForPaymentError,
} from "../../billing.errors";

@Injectable()
export class PaymentService {
  private readonly logger = new Logger(PaymentService.name);

  constructor(
    private readonly payments: FranchiseePaymentRepository,    @Inject(CONTRACTING_READER)    private readonly contracting: ContractingReader,    @Inject(RECEIVABLES_READER)    private readonly receivables: ReceivablesReader,
    private readonly gateway: RazorpayGateway,
    private readonly billingEmitter: BillingEventEmitter,
    private readonly transactions: TransactionService,
  ) {}

  private toPaymentOrderResponse(row: {
    id: number;
    razorpayOrderId: string;
    amount: number | string;
    currency: string;
  }) {
    return {
      razorpayOrderId: row.razorpayOrderId,
      paymentId: row.id,
      amount: Number(row.amount),
      currency: row.currency,
      keyId: this.gateway.getKeyId(),
    };
  }

  /**
   * C1a: what a payment settles is read ONLY from the server-set FK columns.
   *
   * This previously fell back to `acquirerData.agreementId` /
   * `.receivableItemId` / `.payrollId`, which are a client-supplied blob on
   * the generic initiate route. Because no consumer checks the amount or the
   * owner — `ReceivablePlanService.handlePaymentCaptured` settles an item with
   * neither check — a ₹1 payment carrying someone else's item id marked that
   * item paid. The derived endpoints always set the real FK alongside the tag,
   * so nothing legitimate depended on the fallback.
   *
   * `payrollId` is passed as null: it only ever came from that same blob, and
   * no consumer of PaymentCapturedEvent reads it.
   */
  private buildPaymentCapturedEvent(row: FranchiseePayment) {
    const entity = FranchiseePaymentMapper.toDomain(row);
    const event = new PaymentCapturedEvent(
      entity.id,
      entity.franchiseeId ?? null,
      entity.type,
      entity.orderId ?? null,
      entity.franchiseId ?? null,
      null,
      entity.agreementId ?? null,
      entity.receivableItemId ?? null,
      entity.paidAt,
      entity.payerType,
      entity.courseInstructorId ?? null,
      Number(entity.amount ?? 0),
      entity.currency ?? "INR",
      entity.method,
      entity.bank,
      entity.wallet,
      entity.vpa,
      entity.razorpayPaymentId ?? null,
    );
    return event;
  }

  /**
   * Refund phase 1 — record intent in the CALLER's transaction: lock the row,
   * flip to `Refunding` and persist the idempotency key, so a crash after the
   * caller's commit leaves a `Refunding` row the reconciler can re-drive.
   *
   * The persisted `acquirerData.refundIdempotencyKey` is reused whenever
   * present — including `RefundFailed` retries — so a retry can never issue a
   * second gateway refund for the same payment (F2's double-refund window).
   * No gateway call happens here; money moves only in `settleRefund`.
   */
  async beginRefund(input: {
    paymentRowId?: number;
    orderId?: number | null;
    franchiseeId: number | null;
    reason: string;
    requirePayment?: boolean;
    transaction: Transaction;
  }): Promise<
    | { kind: "skip"; paymentId: number | null }
    | {
        kind: "proceed";
        paymentId: number;
        idempotencyKey: string;
        razorpayPaymentId: string;
        amountPaise: number;
        orderId: number | null;
      }
  > {
    const t = input.transaction;
    const row =
      input.paymentRowId != null
        ? await this.payments.findByIdForUpdate(input.paymentRowId, t)
        : await this.payments.findCompletedOrderPaymentForUpdate(
            input.orderId!,
            input.franchiseeId,
            t,
          );
    if (!row) {
      if (input.requirePayment) {
        throw new ErrorException(
          "INVALID_STATE",
          "Completed payment record is required before refund",
        );
      }
      return { kind: "skip", paymentId: null };
    }

    const entity = FranchiseePaymentMapper.toDomain(row);

    if (entity.status === PaymentRecordStatus.Refunded) {
      return { kind: "skip", paymentId: entity.id };
    }

    if (!row.razorpayPaymentId) {
      throw new ErrorException(
        "INVALID_STATE",
        "Captured payment id is required before refund",
      );
    }

    const raw = (entity.acquirerData ?? {})["refundIdempotencyKey"];
    const existing = typeof raw === "string" ? raw.trim() : "";
    let idempotencyKey: string;
    if (existing) {
      idempotencyKey = existing;
    } else if (entity.status === PaymentRecordStatus.Refunding) {
      throw new ErrorException(
        "INVALID_STATE",
        "In-flight refund is missing idempotency key",
      );
    } else {
      idempotencyKey =
        input.orderId != null
          ? `refund_order_${input.orderId}_${Date.now()}`
          : `refund_payment_${row.id}_${Date.now()}`;
    }

    const refunding = entity.markRefunding(idempotencyKey);
    if (refunding !== entity) {
      await this.payments.updateById(row.id, refunding.toRefundingPatch(), {
        transaction: t,
      });
    }

    return {
      kind: "proceed",
      paymentId: row.id,
      idempotencyKey,
      razorpayPaymentId: row.razorpayPaymentId,
      amountPaise: Math.round(Number(row.amount ?? 0) * 100),
      orderId: entity.orderId ?? input.orderId ?? null,
    };
  }

  /**
   * Refund phase 2 — move the money OUTSIDE any caller transaction and record
   * the gateway outcome:
   * - `processed`            → `Refunded` + durable BILLING_PAYMENT_REFUNDED
   * - `pending` / `created`  → STAY `Refunding`, persist
   *   `acquirerData.refundGatewayId` (the webhook / reconciler finishes it —
   *   a gateway-pending refund is not a terminal success)
   * - gateway error          → `RefundFailed` (reconciler re-drives with the
   *   same idempotency key); the error is returned, not thrown.
   */
  async settleRefund(input: {
    paymentId: number;
    orderId: number | null;
    idempotencyKey: string;
    razorpayPaymentId: string;
    amountPaise: number;
    reason: string;
  }): Promise<{ outcome: "refunded" | "pending" | "failed"; error?: unknown }> {
    let refundResult: { id: string; status?: string; amount?: number };
    try {
      refundResult = await this.gateway.refundPayment(
        input.razorpayPaymentId,
        input.amountPaise,
        {
          reason: input.reason,
          ...(input.orderId != null ? { orderId: String(input.orderId) } : {}),
          paymentId: String(input.paymentId),
        },
        { idempotencyKey: input.idempotencyKey },
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      this.logger.error(
        `Razorpay refund failed for payment ${input.paymentId}: ${msg}`,
      );
      await this.transactions.run(async (t) => {
        const row = await this.payments.findByIdForUpdate(input.paymentId, t);
        if (!row) return;
        const entity = FranchiseePaymentMapper.toDomain(row);
        if (entity.status === PaymentRecordStatus.Refunding) {
          const failed = entity.markRefundFailed(msg);
          await this.payments.updateById(row.id, failed.toRefundPatch(), {
            transaction: t,
          });
        }
      });
      return { outcome: "failed", error: err };
    }

    const gatewayStatus = (refundResult.status ?? "").toLowerCase();
    if (gatewayStatus === "pending" || gatewayStatus === "created") {
      await this.transactions.run(async (t) => {
        const row = await this.payments.findByIdForUpdate(input.paymentId, t);
        if (!row) return;
        const entity = FranchiseePaymentMapper.toDomain(row);
        const pending = entity.recordRefundPending(refundResult.id);
        if (pending !== entity) {
          await this.payments.updateById(row.id, pending.toRefundingPatch(), {
            transaction: t,
          });
        }
      });
      this.logger.log(
        `Refund ${refundResult.id} for payment ${input.paymentId} is '${gatewayStatus}' at the gateway — staying Refunding until webhook/reconciler confirms`,
      );
      return { outcome: "pending" };
    }

    await this.transactions.run(async (t) => {
      const row = await this.payments.findByIdForUpdate(input.paymentId, t);
      if (!row) return;
      const entity = FranchiseePaymentMapper.toDomain(row);
      if (entity.status === PaymentRecordStatus.Refunded) return;
      const refunded = entity.markRefunded({
        id: refundResult.id,
        status: refundResult.status,
        amount: refundResult.amount ?? input.amountPaise,
        reason: input.reason,
      });
      await this.payments.updateById(row.id, refunded.toRefundPatch(), {
        transaction: t,
      });
      await this.billingEmitter.emitPaymentRefunded(
        new BillingPaymentRefundedEvent(
          row.id,
          entity.orderId ?? null,
          refundResult.id,
          refundResult.amount ?? input.amountPaise,
        ),
        { transaction: t },
      );
    });

    return { outcome: "refunded" };
  }

  async refundCompletedOrderPaymentForOrder(input: {
    orderId: number;
    franchiseeId: number | null;
    reason: string;
    requirePayment?: boolean;
  }): Promise<{ refunded: boolean; paymentId: number | null }> {
    const phase1 = await this.transactions.run(async (t) =>
      this.beginRefund({
        orderId: input.orderId,
        franchiseeId: input.franchiseeId,
        reason: input.reason,
        requirePayment: input.requirePayment,
        transaction: t,
      }),
    );

    if (phase1.kind === "skip") {
      return { refunded: false, paymentId: phase1.paymentId };
    }

    const settle = await this.settleRefund({
      paymentId: phase1.paymentId,
      orderId: phase1.orderId,
      idempotencyKey: phase1.idempotencyKey,
      razorpayPaymentId: phase1.razorpayPaymentId,
      amountPaise: phase1.amountPaise,
      reason: input.reason,
    });
    if (settle.outcome === "failed") {
      // Preserve the historical contract: direct callers see the gateway error.
      throw settle.error;
    }

    return {
      refunded: settle.outcome === "refunded",
      paymentId: phase1.paymentId,
    };
  }

  /**
   * F1 compensation: refund a Completed ORDER_PAYMENT that never got its
   * order, keyed by payment row id (orphans are unreachable by orderId).
   * Verifies the row is still an orphan under lock before recording intent.
   */
  async refundOrphanOrderPayment(input: {
    paymentId: number;
    reason: string;
  }): Promise<{ refunded: boolean; paymentId: number | null }> {
    const phase1 = await this.transactions.run(async (t) => {
      const row = await this.payments.findByIdForUpdate(input.paymentId, t);
      if (!row) {
        return { kind: "skip" as const, paymentId: null as number | null };
      }
      const entity = FranchiseePaymentMapper.toDomain(row);
      const redrivable =
        entity.status === PaymentRecordStatus.Completed ||
        entity.status === PaymentRecordStatus.Refunding ||
        entity.status === PaymentRecordStatus.RefundFailed;
      if (
        entity.type !== PaymentType.ORDER_PAYMENT ||
        entity.orderId != null ||
        !redrivable
      ) {
        this.logger.warn(
          `refundOrphanOrderPayment skipped: payment ${row.id} is ${entity.status} (orderId=${entity.orderId ?? "null"}, type=${entity.type})`,
        );
        return { kind: "skip" as const, paymentId: row.id as number | null };
      }
      const annotated = entity.recordOrphanRefundReason(input.reason);
      await this.payments.updateById(row.id, annotated.toAcquirerDataPatch(), {
        transaction: t,
      });
      return this.beginRefund({
        paymentRowId: input.paymentId,
        franchiseeId: null,
        reason: input.reason,
        requirePayment: true,
        transaction: t,
      });
    });

    if (phase1.kind === "skip") {
      return { refunded: false, paymentId: phase1.paymentId };
    }

    const settle = await this.settleRefund({
      paymentId: phase1.paymentId,
      orderId: phase1.orderId,
      idempotencyKey: phase1.idempotencyKey,
      razorpayPaymentId: phase1.razorpayPaymentId,
      amountPaise: phase1.amountPaise,
      reason: input.reason,
    });
    return {
      refunded: settle.outcome === "refunded",
      paymentId: phase1.paymentId,
    };
  }

  /**
   * Stuck-refund re-drive (reconciler): `RefundFailed` rows, or `Refunding`
   * rows that never recorded a gateway refund id, are safe to settle again —
   * `beginRefund` reuses the persisted idempotency key, so the gateway
   * deduplicates.
   */
  async redriveRefund(
    paymentId: number,
  ): Promise<{ refunded: boolean; paymentId: number | null }> {
    const reason = "reconciler_refund_redrive";
    const phase1 = await this.transactions.run(async (t) =>
      this.beginRefund({
        paymentRowId: paymentId,
        franchiseeId: null,
        reason,
        requirePayment: false,
        transaction: t,
      }),
    );
    if (phase1.kind === "skip") {
      return { refunded: false, paymentId: phase1.paymentId };
    }
    const settle = await this.settleRefund({
      paymentId: phase1.paymentId,
      orderId: phase1.orderId,
      idempotencyKey: phase1.idempotencyKey,
      razorpayPaymentId: phase1.razorpayPaymentId,
      amountPaise: phase1.amountPaise,
      reason,
    });
    return {
      refunded: settle.outcome === "refunded",
      paymentId: phase1.paymentId,
    };
  }

  /**
   * Gateway-confirmed refund outcome (webhook `refund.processed` /
   * `refund.failed`, or the reconciler's `fetchRefund` probe). Only a
   * `Refunding` row transitions; anything else is a no-op — terminal states
   * never regress on late webhook redelivery.
   */
  async applyGatewayRefundOutcome(input: {
    refundId: string;
    razorpayPaymentId: string;
    outcome: "processed" | "failed";
  }): Promise<{ applied: boolean }> {
    return this.transactions.run(async (t) => {
      const row = await this.payments.findOneByRazorpayPaymentIdForUpdate(
        input.razorpayPaymentId,
        t,
      );
      if (!row) {
        this.logger.warn(
          `refund ${input.refundId}: no payment row for gateway payment ${input.razorpayPaymentId}`,
        );
        return { applied: false };
      }
      const entity = FranchiseePaymentMapper.toDomain(row);
      if (entity.status !== PaymentRecordStatus.Refunding) {
        this.logger.log(
          `refund ${input.refundId} outcome '${input.outcome}' ignored: payment ${row.id} is ${entity.status}`,
        );
        return { applied: false };
      }

      if (input.outcome === "processed") {
        const refunded = entity.markRefunded({
          id: input.refundId,
          status: "processed",
          reason: "gateway_confirmed",
        });
        await this.payments.updateById(row.id, refunded.toRefundPatch(), {
          transaction: t,
        });
        await this.billingEmitter.emitPaymentRefunded(
          new BillingPaymentRefundedEvent(
            row.id,
            entity.orderId ?? null,
            input.refundId,
            null,
          ),
          { transaction: t },
        );
        return { applied: true };
      }

      const failed = entity.markRefundFailed(
        `Gateway reported refund ${input.refundId} as failed`,
      );
      await this.payments.updateById(row.id, failed.toRefundPatch(), {
        transaction: t,
      });
      this.logger.error(
        `Razorpay refund ${input.refundId} FAILED for payment ${row.id} (order ${entity.orderId ?? "-"}) — reconciler will re-drive`,
      );
      return { applied: true };
    });
  }

  /**
   * Orphan-recovery bookkeeping (F1 reconciler): count a transient recovery
   * failure on the payment row. Returns the new attempt count.
   */
  async recordOrphanRecoveryAttempt(
    paymentId: number,
    error: string,
  ): Promise<number> {
    return this.transactions.run(async (t) => {
      const row = await this.payments.findByIdForUpdate(paymentId, t);
      if (!row) return 0;
      const entity = FranchiseePaymentMapper.toDomain(row);
      const recorded = entity.recordOrphanRecoveryAttempt(error);
      await this.payments.updateById(row.id, recorded.toAcquirerDataPatch(), {
        transaction: t,
      });
      return recorded.orphanRecoveryAttempts;
    });
  }

  /** Create Razorpay order + pending DB row (amount in main currency e.g. INR). */
  async initiatePayment(input: InitiatePaymentInput) {
    if (!Number.isFinite(input.amount) || input.amount <= 0) {
      throw new ErrorException(
        "BAD_REQUEST",
        "Payment amount must be greater than zero",
      );
    }
    const currency = input.currency ?? "INR";
    if (input.payerType === PaymentPayerType.FRANCHISEE) {
      if (!input.franchiseeId) {
        throw new ErrorException(
          "BAD_REQUEST",
          "franchiseeId is required for franchisee payments",
        );
      }
    }
    if (input.payerType === PaymentPayerType.COURSE_INSTRUCTOR) {
      if (!input.courseInstructorId) {
        throw new ErrorException(
          "BAD_REQUEST",
          "courseInstructorId is required for course instructor payments",
        );
      }
    }
    const receipt = `fp_${Date.now()}`;
    const amountPaise = Math.round(Number(input.amount) * 100);
    const rz = await this.gateway.createOrder(amountPaise, currency, receipt, {
      type: input.type,
      payerType: input.payerType,
      franchiseeId:
        input.franchiseeId != null ? String(input.franchiseeId) : undefined,
      courseInstructorId:
        input.courseInstructorId != null
          ? String(input.courseInstructorId)
          : undefined,
    });
    const row = await this.payments.create({
      payerType: input.payerType,
      franchiseeId: input.franchiseeId ?? null,
      courseInstructorId: input.courseInstructorId ?? null,
      franchiseId: input.franchiseId,
      type: input.type,
      orderId: input.orderId ?? null,
      agreementId: input.agreementId ?? null,
      receivableItemId: input.receivableItemId ?? null,
      razorpayOrderId: rz.id,
      amount: input.amount,
      currency,
      status: PaymentRecordStatus.Pending,
      acquirerData: input.acquirerData ?? null,
      goodsGstAmount: input.goodsGstAmount ?? null,
    });
    return this.toPaymentOrderResponse(row);
  }

  /** Agreement page: amount and type derived from agreement row; frontend sends only agreementId. */
  async initiateAgreementPayment(input: InitiateAgreementPaymentInput) {
    const row = await this.contracting.requireSignedAgreementForPayment(
      input.agreementId,
      input.franchiseeId,
    );

    const receivableInitial =
      await this.receivables.getAgreementInitialPayableItem({
        agreementId: input.agreementId,
        franchiseeId: input.franchiseeId,
      });
    if (receivableInitial) {
      return this.initiateReceivableItemPayment({
        franchiseeId: input.franchiseeId,
        agreementId: input.agreementId,
      });
    }

    // Post-unification there is no agreement.paymentId — an agreement that
    // already entered force has its fee settled.
    if (row.activatedAt != null || row.status === AgreementStatus.Active) {
      throw new ErrorException(
        "INVALID_STATE",
        "Agreement payment has already been recorded",
      );
    }

    const fee = row.franchiseFee != null ? Number(row.franchiseFee) : NaN;
    if (!Number.isFinite(fee) || fee <= 0) {
      throw new ErrorException(
        "BAD_REQUEST",
        "Agreement has no payable amount",
      );
    }
    const breakdown = applyGstToFranchiseFee(fee, row.gstFranchiseFee);
    const total = breakdown.payable;
    let paymentType: PaymentType;
    if (row.origin === AgreementOrigin.RENEWAL) {
      paymentType = PaymentType.RENEWAL_FEE;
    } else if (row.kind === AgreementKind.FRANCHISE) {
      paymentType = PaymentType.FRANCHISE_FEE;
    } else if (row.kind === AgreementKind.PROGRAM) {
      paymentType = PaymentType.PROGRAM_FEE;
    } else {
      throw new ErrorException(
        "INVALID_STATE",
        "Unsupported agreement kind for payment",
      );
    }
    return this.initiatePayment({
      payerType: PaymentPayerType.FRANCHISEE,
      franchiseeId: input.franchiseeId,
      franchiseId: row.franchiseId,
      type: paymentType,
      amount: total,
      orderId: null,
      agreementId: input.agreementId,
      acquirerData: { agreementId: input.agreementId },
      goodsGstAmount: breakdown.gst,
    });
  }

  async initiateReceivableItemPayment(
    input: InitiateReceivableItemPaymentInput,
  ) {
    const item = await this.receivables.getNextPayableItemForAgreement({
      agreementId: input.agreementId,
      franchiseeId: input.franchiseeId,
    });
    if (!item) {
      throw new ErrorException(
        "NOT_FOUND",
        "Receivable item not found or already paid",
      );
    }

    // Receivable items (down payment + monthly installments) are slices of the
    // franchise fee, so they inherit its GST treatment. When the agreement's
    // franchiseFee is NOT GST-inclusive, the +18% is added at the moment of
    // payment so the Razorpay order matches what the franchisee sees as the
    // payable total.
    // Uses the receivable-item guard which accepts both `Approved` (first
    // installment / down payment) and `Valid` (subsequent installments after
    // the agreement was activated by `activateOnInstallmentInitialPayment`).
    const agreement =
      await this.contracting.requireSignedAgreementForReceivableItemPayment(
        input.agreementId,
        input.franchiseeId,
      );
    const itemBreakdown = applyGstToFranchiseFee(
      Number(item.amount),
      agreement.gstFranchiseFee,
    );

    return this.initiatePayment({
      payerType: PaymentPayerType.FRANCHISEE,
      franchiseeId: input.franchiseeId,
      franchiseId: item.franchiseId,
      type: PaymentType.FRANCHISE_FEE,
      amount: itemBreakdown.payable,
      orderId: null,
      agreementId: item.agreementId,
      receivableItemId: item.receivableItemId,
      acquirerData: {
        agreementId: item.agreementId,
        receivableItemId: item.receivableItemId,
        receivableKind: item.kind,
        receivableLabel: item.label,
      },
      goodsGstAmount: itemBreakdown.gst,
    });
  }

  async verifyOrderPayment(input: VerifyOrderPaymentInput) {
    // Pre-transaction: ownership checks and gateway calls (no DB writes yet)
    const initialRow = await this.payments.findOneByRazorpayOrderId(
      input.razorpayOrderId,
    );
    if (!initialRow)
      throw new ErrorException("NOT_FOUND", "Payment record not found");
    const payerType = initialRow.payerType ?? PaymentPayerType.FRANCHISEE;
    if (payerType === PaymentPayerType.FRANCHISEE) {
      if (
        initialRow.franchiseeId == null ||
        initialRow.franchiseeId !== input.franchiseeId
      ) {
        throw new ErrorException(
          "FORBIDDEN",
          "Payment belongs to another user",
        );
      }
    } else if (payerType === PaymentPayerType.COURSE_INSTRUCTOR) {
      if (
        initialRow.courseInstructorId == null ||
        initialRow.courseInstructorId !== input.courseInstructorId
      ) {
        throw new ErrorException(
          "FORBIDDEN",
          "Payment belongs to another user",
        );
      }
    }
    if (initialRow.status === PaymentRecordStatus.Completed) {
      // Already verified: re-emit PAYMENT_CAPTURED so a consumer that missed
      // the original emission can catch up (a lost capture event otherwise
      // strands order/agreement activation with no recovery path). Consumers
      // are replay-safe: order markPaid re-checks status, receivables dedupe
      // via recordOnce, agreement activation is an idempotent no-op.
      await this.billingEmitter.emitPaymentCaptured(
        this.buildPaymentCapturedEvent(initialRow),
      );
      return { ok: true };
    }

    const ok = this.gateway.verifySignature(
      input.razorpayOrderId,
      input.razorpayPaymentId,
      input.signature,
    );
    if (!ok) throw new ErrorException("UNAUTHORIZED", "Invalid signature");

    await this.applyGatewayCapture({
      razorpayOrderId: input.razorpayOrderId,
      razorpayPaymentId: input.razorpayPaymentId,
    });
    return { ok: true };
  }

  /**
   * Shared completion tail for every capture-truth source (client verify,
   * Razorpay webhook, stale-Pending reconciler, abandon gateway-confirm):
   * fetch the authoritative payment from the gateway, require `captured`,
   * then lock-recheck-complete and emit BOTH durable events. The row lock
   * makes webhook-vs-verify racing safe; an already-Completed row still
   * re-emits both events (replay-safe consumers catch up on lost deliveries).
   */
  async applyGatewayCapture(input: {
    razorpayOrderId: string;
    razorpayPaymentId: string;
  }): Promise<{ completed: boolean }> {
    const remote = await this.gateway.fetchPayment(input.razorpayPaymentId);
    if (remote.status !== "captured")
      throw new ErrorException("BAD_REQUEST", "Payment not captured");

    // Atomic: lock row, re-check status, mark completed
    const fresh = await this.transactions.run(async (t) => {
      const row = await this.payments.findOneByRazorpayOrderIdForUpdate(
        input.razorpayOrderId,
        t,
      );
      if (!row)
        throw new ErrorException("NOT_FOUND", "Payment record not found");
      if (row.status === PaymentRecordStatus.Completed)
        return this.payments.findById(row.id);
      const entity = FranchiseePaymentMapper.toDomain(row);
      const completed = entity.complete(input.razorpayPaymentId, remote);
      await this.payments.updateById(row.id, completed.toCompletionPatch(), {
        transaction: t,
      });
      return this.payments.findById(row.id);
    });
    if (fresh) {
      await this.billingEmitter.emitPaymentCaptured(
        this.buildPaymentCapturedEvent(fresh),
      );
      return { completed: true };
    }
    return { completed: false };
  }

  /**
   * Called when the franchisee closes/cancels Razorpay checkout or the client reports failure
   * before capture. Only pending rows are updated; completed payments are left unchanged (idempotent).
   */
  async reportPaymentAbandoned(input: ReportPaymentAbandonedInput) {
    if (input.paymentId == null && !input.razorpayOrderId?.trim()) {
      throw new ErrorException(
        "BAD_REQUEST",
        "paymentId or razorpayOrderId is required",
      );
    }
    const row =
      input.paymentId != null
        ? await this.payments.findById(input.paymentId)
        : await this.payments.findOneByRazorpayOrderId(
            input.razorpayOrderId!.trim(),
          );
    if (!row) throw new ErrorException("NOT_FOUND", "Payment record not found");
    const entity = FranchiseePaymentMapper.toDomain(row);
    const payerType = entity.payerType ?? PaymentPayerType.FRANCHISEE;
    if (payerType === PaymentPayerType.FRANCHISEE) {
      if (entity.franchiseeId !== input.franchiseeId) {
        throw new ErrorException(
          "FORBIDDEN",
          "Payment belongs to another user",
        );
      }
    } else if (payerType === PaymentPayerType.COURSE_INSTRUCTOR) {
      if (entity.courseInstructorId !== input.courseInstructorId) {
        throw new ErrorException(
          "FORBIDDEN",
          "Payment belongs to another user",
        );
      }
    }
    // Gateway confirm before trusting the client (F22): a captured payment
    // must never be flipped to Failed by a racing beforeunload beacon. Null
    // (mock/dev, no client) is inconclusive — proceed as before for dev UX.
    if (entity.status === PaymentRecordStatus.Pending) {
      const gatewayPayments = await this.gateway.fetchPaymentsForOrder(
        row.razorpayOrderId,
      );
      if (gatewayPayments) {
        const captured = gatewayPayments.find((p) => p.status === "captured");
        if (captured) {
          this.logger.warn(
            `abandon blocked: payment ${entity.id} is captured at the gateway (${captured.id}) — completing instead`,
          );
          await this.applyGatewayCapture({
            razorpayOrderId: row.razorpayOrderId,
            razorpayPaymentId: captured.id,
          });
          return { ok: true, updated: false, captured: true };
        }
        const authorized = gatewayPayments.find(
          (p) => p.status === "authorized",
        );
        if (authorized) {
          this.logger.warn(
            `abandon deferred: payment ${entity.id} is authorized at the gateway — leaving Pending for capture/reconciler`,
          );
          return { ok: true, updated: false };
        }
      }
    }

    const note =
      input.note?.trim() ||
      "Client cancelled checkout (payment modal dismissed)";
    const abandoned = entity.abandon(note);
    if (abandoned === entity) {
      this.logger.warn(
        `abandon ignored: payment ${entity.id} already ${entity.status}`,
      );
      return { ok: true, updated: false };
    }
    await this.payments.updateById(entity.id, abandoned.toAbandonPatch());
    this.logger.log(
      `Payment ${entity.id} marked Failed — client abandon: ${note}`,
    );

    const acquirer = (entity.acquirerData ?? null) as {
      orderId?: number;
    } | null;
    const orderId = entity.orderId ?? acquirer?.orderId ?? null;
    await this.billingEmitter.emitPaymentAbandoned(
      new PaymentAbandonedEvent(
        entity.id,
        entity.type,
        entity.franchiseeId ?? null,
        entity.courseInstructorId ?? null,
        orderId,
        note,
        entity.payerType ?? null,
      ),
    );

    return { ok: true, updated: true };
  }

  /**
   * CI training-fee checkout: receivables asserts ownership + sequential
   * unlock and supplies the charge facts; the payment row carries a REAL
   * receivableItemId FK from initiation. An existing pending order for the
   * same item/amount is reused (idempotent checkout).
   */
  async initiateTrainingFeeItemPayment(input: {
    courseInstructorId: number;
    receivableItemId: number;
    amount: number;
    agreementId: number;
    franchiseId: string;
    ownerFranchiseeId: number | null;
    currency?: string;
  }) {
    const pending = await this.payments.findPendingByReceivableItemId(
      input.receivableItemId,
    );
    if (
      pending &&
      pending.courseInstructorId === input.courseInstructorId &&
      Math.abs(Number(pending.amount) - input.amount) < 0.01
    ) {
      return this.toPaymentOrderResponse(pending);
    }
    return this.initiatePayment({
      payerType: PaymentPayerType.COURSE_INSTRUCTOR,
      franchiseeId: input.ownerFranchiseeId,
      courseInstructorId: input.courseInstructorId,
      franchiseId: input.franchiseId,
      type: PaymentType.CI_TRAINING_FEE,
      amount: input.amount,
      orderId: null,
      agreementId: input.agreementId,
      receivableItemId: input.receivableItemId,
      acquirerData: {
        receivableItemId: input.receivableItemId,
        agreementId: input.agreementId,
      },
      currency: input.currency ?? "INR",
    });
  }

  /**
   * Admin manual/backfill payment row — billing owns its table. Used by the
   * receivables record-payment flow and the admin-setup back-fill (real money
   * trail instead of fabricated waives).
   */
  async recordManualReceivablePayment(
    input: {
      receivableItemId: number;
      agreementId: number;
      franchiseId: string;
      franchiseeId: number | null;
      courseInstructorId: number | null;
      payerType: "FRANCHISEE" | "COURSE_INSTRUCTOR";
      type: PaymentType;
      amount: number;
      paidAt: Date;
      method: string;
      reference: string | null;
      adminId: number;
    },
    opts?: { transaction?: Transaction },
  ): Promise<number> {
    const row = await this.payments.create(
      {
        franchiseeId: input.franchiseeId,
        payerType:
          input.payerType === "COURSE_INSTRUCTOR"
            ? PaymentPayerType.COURSE_INSTRUCTOR
            : PaymentPayerType.FRANCHISEE,
        courseInstructorId: input.courseInstructorId,
        franchiseId: input.franchiseId,
        type: input.type,
        agreementId: input.agreementId,
        receivableItemId: input.receivableItemId,
        razorpayOrderId: `admin-manual-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`,
        razorpayPaymentId: null,
        amount: input.amount,
        currency: "INR",
        status: PaymentRecordStatus.Completed,
        method: input.method,
        acquirerData: {
          manualEntry: true,
          adminId: input.adminId,
          ...(input.reference ? { reference: input.reference } : {}),
        },
        paidAt: input.paidAt,
      } as any,
      opts?.transaction ? ({ transaction: opts.transaction } as any) : undefined,
    );
    return (row as { id: number }).id;
  }

  /**
   * Admin offline collection of the LUMP-SUM agreement fee (franchise /
   * program / renewal). Installment agreements are rejected — their offline
   * collections go through `recordManualReceivablePayment` per schedule item.
   *
   * Creates a Completed manual payment row and emits PAYMENT_CAPTURED, so
   * activation rides the exact same listener path as a Razorpay capture
   * (AgreementPaymentListener is idempotent via recordOnce).
   */
  async recordManualAgreementFeePayment(input: {
    agreementId: number;
    paidAt: Date;
    mode: string;
    reference: string | null;
    adminId: number;
  }): Promise<{ paymentId: number; amount: number }> {
    if (input.paidAt > new Date()) {
      throw new ManualPaymentDateInFutureError();
    }

    const byId = await this.contracting.getAgreementRecordsByIds([
      input.agreementId,
    ]);
    const record = byId.get(input.agreementId);
    if (!record) {
      throw new AgreementNotFoundForPaymentError();
    }

    // Same invariant the online flow enforces (non-CI, APPROVED, fully signed).
    const row = await this.contracting.requireSignedAgreementForPayment(
      input.agreementId,
      record.franchiseeId,
    );

    const receivableInitial =
      await this.receivables.getAgreementInitialPayableItem({
        agreementId: input.agreementId,
        franchiseeId: record.franchiseeId,
      });
    if (receivableInitial) {
      throw new AgreementFeeOnInstallmentPlanError();
    }

    if (row.activatedAt != null || row.status === AgreementStatus.Active) {
      throw new AgreementFeeAlreadyRecordedError();
    }
    const priorPayments = await this.payments.findCompletedByAgreementId(
      input.agreementId,
    );
    if (priorPayments.some((p) => p.receivableItemId == null)) {
      throw new AgreementFeeAlreadyRecordedError(
        "A completed payment already exists for this agreement",
      );
    }

    const fee = row.franchiseFee != null ? Number(row.franchiseFee) : NaN;
    if (!Number.isFinite(fee) || fee <= 0) {
      throw new AgreementHasNoPayableFeeError();
    }
    const breakdown = applyGstToFranchiseFee(fee, row.gstFranchiseFee);
    let paymentType: PaymentType;
    if (row.origin === AgreementOrigin.RENEWAL) {
      paymentType = PaymentType.RENEWAL_FEE;
    } else if (row.kind === AgreementKind.FRANCHISE) {
      paymentType = PaymentType.FRANCHISE_FEE;
    } else if (row.kind === AgreementKind.PROGRAM) {
      paymentType = PaymentType.PROGRAM_FEE;
    } else {
      throw new UnsupportedAgreementKindForPaymentError();
    }

    const created = await this.payments.create({
      franchiseeId: record.franchiseeId,
      payerType: PaymentPayerType.FRANCHISEE,
      courseInstructorId: null,
      franchiseId: row.franchiseId,
      type: paymentType,
      agreementId: input.agreementId,
      receivableItemId: null,
      razorpayOrderId: `admin-manual-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`,
      razorpayPaymentId: null,
      amount: breakdown.payable,
      currency: "INR",
      status: PaymentRecordStatus.Completed,
      method: input.mode,
      acquirerData: {
        manualEntry: true,
        adminId: input.adminId,
        ...(input.reference ? { reference: input.reference } : {}),
      },
      goodsGstAmount: breakdown.gst,
      paidAt: input.paidAt,
    } as any);

    await this.billingEmitter.emitPaymentCaptured(
      this.buildPaymentCapturedEvent(created as FranchiseePayment),
    );
    return {
      paymentId: (created as { id: number }).id,
      amount: breakdown.payable,
    };
  }

  verifyCourseInstructorPayment(input: {
    courseInstructorId: number;
    razorpayOrderId: string;
    razorpayPaymentId: string;
    signature: string;
  }) {
    return this.verifyOrderPayment({
      razorpayOrderId: input.razorpayOrderId,
      razorpayPaymentId: input.razorpayPaymentId,
      signature: input.signature,
      courseInstructorId: input.courseInstructorId,
      franchiseeId: null,
    });
  }
}
