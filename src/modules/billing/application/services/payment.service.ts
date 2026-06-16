import { Injectable, Logger, Inject, forwardRef } from "@nestjs/common";
import { TransactionService } from "@infra/database/transaction.service";
import { FranchiseePaymentRepository } from "../../infrastructure/repositories/franchisee-payment.repository";
import { RazorpayGateway } from "../../infrastructure/gateways/razorpay.gateway";
import {
  AgreementType,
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
  PaymentAbandonedEvent,
  PaymentVerifiedEvent,
} from "@shared/events/domain-events.classes";
import { BillingEventEmitter } from "../../events/billing.emitter";
import { ContractingReadFacade } from "../../../contracting/application/services/contracting-read.facade";
import { ReceivablesReadFacade } from "../../../receivables/application/services/receivables-read.facade";
import { applyGstToFranchiseFee } from "./gst.util";
import type { FranchiseePayment } from "../../infrastructure/persistence/franchisee-payment.model";

@Injectable()
export class PaymentService {
  private readonly logger = new Logger(PaymentService.name);

  constructor(
    private readonly payments: FranchiseePaymentRepository,
    @Inject(forwardRef(() => ContractingReadFacade))
    private readonly contracting: ContractingReadFacade,
    private readonly receivables: ReceivablesReadFacade,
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

  private buildPaymentVerifiedEvent(row: FranchiseePayment) {
    const entity = FranchiseePaymentMapper.toDomain(row);
    const type = entity.type;
    const acquirer = entity.acquirerData as {
      payrollId?: number;
      ciTrainingIds?: number[];
      ciTrainingReceivableId?: number;
      agreementId?: number;
      receivableItemId?: number;
    } | null;
    const payrollId =
      type === PaymentType.PROGRAM_FEE ? (acquirer?.payrollId ?? null) : null;
    const ciTrainingIds =
      type === PaymentType.CI_TRAINING_FEE
        ? (acquirer?.ciTrainingIds ?? [])
        : null;
    const ciTrainingReceivableId =
      type === PaymentType.CI_TRAINING_FEE
        ? (acquirer?.ciTrainingReceivableId ?? null)
        : null;
    const agreementId = entity.agreementId ?? acquirer?.agreementId ?? null;
    const receivableItemId =
      entity.receivableItemId ?? acquirer?.receivableItemId ?? null;
    return new PaymentVerifiedEvent(
      entity.id,
      entity.franchiseeId ?? null,
      type,
      entity.orderId ?? null,
      entity.franchiseId ?? null,
      payrollId,
      ciTrainingIds,
      agreementId,
      receivableItemId,
      entity.paidAt,
      entity.payerType,
      entity.courseInstructorId ?? null,
      ciTrainingReceivableId,
    );
  }

  async refundCompletedOrderPaymentForOrder(input: {
    orderId: number;
    franchiseeId: number | null;
    reason: string;
    requirePayment?: boolean;
  }): Promise<{ refunded: boolean; paymentId: number | null }> {
    const phase1 = await this.transactions.run(async (t) => {
      const row = await this.payments.findCompletedOrderPaymentForUpdate(
        input.orderId,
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
        return {
          kind: "skip" as const,
          paymentId: null as number | null,
          row: null,
          idempotencyKey: null as string | null,
        };
      }

      const entity = FranchiseePaymentMapper.toDomain(row);

      if (entity.status === PaymentRecordStatus.Refunded) {
        return {
          kind: "skip" as const,
          paymentId: entity.id,
          row: null,
          idempotencyKey: null as string | null,
        };
      }

      if (!row.razorpayPaymentId) {
        throw new ErrorException(
          "INVALID_STATE",
          "Captured payment id is required before refund",
        );
      }

      let idempotencyKey: string;
      if (entity.status === PaymentRecordStatus.Refunding) {
        const raw = (entity.acquirerData ?? {})["refundIdempotencyKey"];
        const existing = typeof raw === "string" ? raw.trim() : "";
        if (!existing) {
          throw new ErrorException(
            "INVALID_STATE",
            "In-flight refund is missing idempotency key",
          );
        }
        idempotencyKey = existing;
      } else {
        idempotencyKey = `refund_order_${input.orderId}_${Date.now()}`;
      }

      const refunding = entity.markRefunding(idempotencyKey);
      if (refunding !== entity) {
        await this.payments.updateById(row.id, refunding.toRefundingPatch(), {
          transaction: t,
        });
      }

      return {
        kind: "proceed" as const,
        paymentId: row.id,
        idempotencyKey,
        row: {
          id: row.id,
          razorpayPaymentId: row.razorpayPaymentId,
          amount: row.amount,
        },
      };
    });

    if (phase1.kind === "skip") {
      return { refunded: false, paymentId: phase1.paymentId };
    }

    const { id: paymentRowId, razorpayPaymentId, amount } = phase1.row;
    const amountPaise = Math.round(Number(amount ?? 0) * 100);

    let refundResult: { id: string; status?: string; amount?: number };
    try {
      refundResult = await this.gateway.refundPayment(
        razorpayPaymentId,
        amountPaise,
        {
          reason: input.reason,
          orderId: String(input.orderId),
          paymentId: String(paymentRowId),
        },
        { idempotencyKey: phase1.idempotencyKey },
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      this.logger.error(
        `Razorpay refund failed for payment ${paymentRowId}: ${msg}`,
      );
      await this.transactions.run(async (t) => {
        const row = await this.payments.findCompletedOrderPaymentForUpdate(
          input.orderId,
          input.franchiseeId,
          t,
        );
        if (row) {
          const entity = FranchiseePaymentMapper.toDomain(row);
          if (entity.status === PaymentRecordStatus.Refunding) {
            const failed = entity.markRefundFailed(msg);
            await this.payments.updateById(row.id, failed.toRefundPatch(), {
              transaction: t,
            });
          }
        }
      });
      throw err;
    }

    await this.transactions.run(async (t) => {
      const row = await this.payments.findCompletedOrderPaymentForUpdate(
        input.orderId,
        input.franchiseeId,
        t,
      );
      if (!row) return;
      const entity = FranchiseePaymentMapper.toDomain(row);
      const refunded = entity.markRefunded({
        id: refundResult.id,
        status: refundResult.status,
        amount: refundResult.amount ?? amountPaise,
        reason: input.reason,
      });
      await this.payments.updateById(row.id, refunded.toRefundPatch(), {
        transaction: t,
      });
    });

    return { refunded: true, paymentId: paymentRowId };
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

    const canPay = row.paymentId == null || row.paymentId === undefined;
    if (!canPay) {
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
    switch (row.type as AgreementType) {
      case AgreementType.NEW_FRANCHISE:
        paymentType = PaymentType.FRANCHISE_FEE;
        break;
      case AgreementType.NEW_PROGRAM:
        paymentType = PaymentType.PROGRAM_FEE;
        break;
      case AgreementType.RENEWAL:
        paymentType = PaymentType.RENEWAL_FEE;
        break;
      default:
        throw new ErrorException(
          "INVALID_STATE",
          "Unsupported agreement type for payment",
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
      if (initialRow.type === PaymentType.CI_TRAINING_FEE) {
        await this.billingEmitter.emitPaymentVerified(
          this.buildPaymentVerifiedEvent(initialRow),
        );
      }
      return { ok: true };
    }

    const ok = this.gateway.verifySignature(
      input.razorpayOrderId,
      input.razorpayPaymentId,
      input.signature,
    );
    if (!ok) throw new ErrorException("UNAUTHORIZED", "Invalid signature");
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
      const event = this.buildPaymentVerifiedEvent(fresh);
      await this.billingEmitter.emitPaymentCaptured(event);
      await this.billingEmitter.emitPaymentVerified(event);
    }
    return { ok: true };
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
      ciTrainingReceivableId?: number;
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

  async initiateCourseInstructorTrainingPayment(input: {
    courseInstructorId: number;
    franchiseeId: number;
    franchiseId: string;
    amount: number;
    ciTrainingReceivableId: number;
    currency?: string;
  }) {
    return this.initiatePayment({
      payerType: PaymentPayerType.COURSE_INSTRUCTOR,
      franchiseeId: input.franchiseeId,
      courseInstructorId: input.courseInstructorId,
      franchiseId: input.franchiseId,
      type: PaymentType.CI_TRAINING_FEE,
      amount: input.amount,
      orderId: null,
      acquirerData: {
        ciTrainingReceivableId: input.ciTrainingReceivableId,
      },
      currency: input.currency ?? "INR",
    });
  }

  async getPendingCourseInstructorTrainingPayment(input: {
    paymentId: number;
    courseInstructorId: number;
    franchiseeId: number;
    franchiseId: string;
    amount: number;
    ciTrainingReceivableId: number;
  }) {
    const row = await this.payments.findById(input.paymentId);
    if (!row) return null;

    const entity = FranchiseePaymentMapper.toDomain(row);
    const acquirer = (entity.acquirerData ?? null) as {
      ciTrainingReceivableId?: unknown;
    } | null;
    const linkedReceivableId = Number(acquirer?.ciTrainingReceivableId);
    const amountMatches = Math.abs(Number(row.amount) - input.amount) < 0.01;

    if (entity.status !== PaymentRecordStatus.Pending) return null;
    if (entity.payerType !== PaymentPayerType.COURSE_INSTRUCTOR) return null;
    if (entity.type !== PaymentType.CI_TRAINING_FEE) return null;
    if (entity.courseInstructorId !== input.courseInstructorId) return null;
    if (entity.franchiseeId !== input.franchiseeId) return null;
    if (entity.franchiseId !== input.franchiseId) return null;
    if (linkedReceivableId !== input.ciTrainingReceivableId) return null;
    if (!amountMatches) return null;

    return this.toPaymentOrderResponse(row);
  }

  abandonCourseInstructorTrainingPayment(input: {
    courseInstructorId: number;
    paymentId: number;
    note: string;
  }) {
    return this.reportPaymentAbandoned({
      courseInstructorId: input.courseInstructorId,
      franchiseeId: null,
      paymentId: input.paymentId,
      note: input.note,
    });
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
