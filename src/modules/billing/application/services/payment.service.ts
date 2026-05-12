import { Injectable, Logger } from "@nestjs/common";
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
import { PaymentVerifiedEvent } from "@shared/events/domain-events.classes";
import { BillingEventEmitter } from "../../events/billing.emitter";
import { ContractingReadFacade } from "../../../contracting/application/services/contracting-read.facade";
import { ReceivablesReadFacade } from "../../../receivables/application/services/receivables-read.facade";

@Injectable()
export class PaymentService {
  private readonly logger = new Logger(PaymentService.name);

  constructor(
    private readonly payments: FranchiseePaymentRepository,
    private readonly contracting: ContractingReadFacade,
    private readonly receivables: ReceivablesReadFacade,
    private readonly gateway: RazorpayGateway,
    private readonly billingEmitter: BillingEventEmitter,
    private readonly transactions: TransactionService,
  ) {}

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
      franchiseeId: input.franchiseeId != null ? String(input.franchiseeId) : undefined,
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
    });
    return {
      razorpayOrderId: rz.id,
      paymentId: row.id,
      amount: input.amount,
      keyId: this.gateway.getKeyId(),
    };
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

    const total = row.totalAmount != null ? Number(row.totalAmount) : NaN;
    if (!Number.isFinite(total) || total <= 0) {
      throw new ErrorException(
        "BAD_REQUEST",
        "Agreement has no payable amount",
      );
    }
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
    });
  }

  async initiateReceivableItemPayment(
    input: InitiateReceivableItemPaymentInput,
  ) {
    const agreement = await this.contracting.requireSignedAgreementForPayment(
      input.agreementId,
      input.franchiseeId,
    );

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

    return this.initiatePayment({
      payerType: PaymentPayerType.FRANCHISEE,
      franchiseeId: input.franchiseeId,
      franchiseId: item.franchiseId,
      type: PaymentType.FRANCHISE_FEE,
      amount: item.amount,
      orderId: null,
      agreementId: item.agreementId,
      receivableItemId: item.receivableItemId,
      acquirerData: {
        agreementId: item.agreementId,
        receivableItemId: item.receivableItemId,
        receivableKind: item.kind,
        receivableLabel: item.label,
      },
    });
  }

  async verifyOrderPayment(input: VerifyOrderPaymentInput) {
    // Pre-transaction: ownership checks and gateway calls (no DB writes yet)
    const initialRow = await this.payments.findOneByRazorpayOrderId(input.razorpayOrderId);
    if (!initialRow) throw new ErrorException("NOT_FOUND", "Payment record not found");
    const payerType = initialRow.payerType ?? PaymentPayerType.FRANCHISEE;
    if (payerType === PaymentPayerType.FRANCHISEE) {
      if (initialRow.franchiseeId == null || initialRow.franchiseeId !== input.franchiseeId) {
        throw new ErrorException("FORBIDDEN", "Payment belongs to another user");
      }
    } else if (payerType === PaymentPayerType.COURSE_INSTRUCTOR) {
      if (
        initialRow.courseInstructorId == null ||
        initialRow.courseInstructorId !== input.courseInstructorId
      ) {
        throw new ErrorException("FORBIDDEN", "Payment belongs to another user");
      }
    }
    if (initialRow.status === PaymentRecordStatus.Completed) return { ok: true };

    const ok = this.gateway.verifySignature(input.razorpayOrderId, input.razorpayPaymentId, input.signature);
    if (!ok) throw new ErrorException("UNAUTHORIZED", "Invalid signature");
    const remote = await this.gateway.fetchPayment(input.razorpayPaymentId);
    if (remote.status !== "captured") throw new ErrorException("BAD_REQUEST", "Payment not captured");

    // Atomic: lock row, re-check status, mark completed
    const fresh = await this.transactions.run(async (t) => {
      const row = await this.payments.findOneByRazorpayOrderIdForUpdate(input.razorpayOrderId, t);
      if (!row) throw new ErrorException("NOT_FOUND", "Payment record not found");
      if (row.status === PaymentRecordStatus.Completed) return this.payments.findById(row.id);
      const entity = FranchiseePaymentMapper.toDomain(row);
      const completed = entity.complete(input.razorpayPaymentId, remote);
      await this.payments.updateById(row.id, completed.toCompletionPatch(), { transaction: t });
      return this.payments.findById(row.id);
    });
    if (fresh) {
      const freshEntity = FranchiseePaymentMapper.toDomain(fresh);
      const type = freshEntity.type;
      const acquirer = freshEntity.acquirerData as {
        payrollId?: number;
        ciTrainingIds?: number[];
        ciTrainingPurchaseId?: number;
        agreementId?: number;
        receivableItemId?: number;
      } | null;
      const payrollId =
        type === PaymentType.PROGRAM_FEE ? (acquirer?.payrollId ?? null) : null;
      const ciTrainingIds =
        type === PaymentType.CI_TRAINING_FEE
          ? (acquirer?.ciTrainingIds ?? [])
          : null;
      const ciTrainingPurchaseId =
        type === PaymentType.CI_TRAINING_FEE
          ? (acquirer?.ciTrainingPurchaseId ?? null)
          : null;
      const agreementId = freshEntity.agreementId ?? acquirer?.agreementId ?? null;
      const receivableItemId = freshEntity.receivableItemId ?? null;
      const event = new PaymentVerifiedEvent(
        freshEntity.id,
        freshEntity.franchiseeId ?? null,
        type,
        freshEntity.orderId ?? null,
        freshEntity.franchiseId ?? null,
        payrollId,
        ciTrainingIds,
        agreementId,
        receivableItemId,
        freshEntity.paidAt,
        freshEntity.payerType,
        freshEntity.courseInstructorId ?? null,
        ciTrainingPurchaseId,
      );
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
        throw new ErrorException("FORBIDDEN", "Payment belongs to another user");
      }
    } else if (payerType === PaymentPayerType.COURSE_INSTRUCTOR) {
      if (entity.courseInstructorId !== input.courseInstructorId) {
        throw new ErrorException("FORBIDDEN", "Payment belongs to another user");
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
    return { ok: true, updated: true };
  }

  async initiateCourseInstructorTrainingPayment(input: {
    courseInstructorId: number;
    franchiseeId: number;
    franchiseId: string;
    amount: number;
    packagePurchaseId: number;
    packageIds: number[];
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
        ciTrainingPurchaseId: input.packagePurchaseId,
        ciTrainingPackageIds: input.packageIds,
      },
      currency: input.currency ?? 'INR',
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
