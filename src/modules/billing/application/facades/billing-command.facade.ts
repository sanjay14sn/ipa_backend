import { Injectable } from "@nestjs/common";
import { PaymentService } from "../services/payment.service";

@Injectable()
export class BillingCommandFacade {
  constructor(private readonly payments: PaymentService) {}

  /** CI training-fee checkout (receivables supplies the validated charge facts). */
  initiateTrainingFeeItemPayment(input: {
    courseInstructorId: number;
    receivableItemId: number;
    amount: number;
    agreementId: number;
    franchiseId: string;
    ownerFranchiseeId: number | null;
    currency?: string;
  }) {
    return this.payments.initiateTrainingFeeItemPayment(input);
  }

  /** Admin manual/backfill payment row — billing owns the insert. */
  recordManualReceivablePayment(
    input: Parameters<
      typeof this.payments.recordManualReceivablePayment
    >[0],
    opts?: Parameters<typeof this.payments.recordManualReceivablePayment>[1],
  ) {
    return this.payments.recordManualReceivablePayment(input, opts);
  }

  /** F1: refund a Completed ORDER_PAYMENT that never got its order (keyed by payment id). */
  refundOrphanOrderPayment(input: { paymentId: number; reason: string }) {
    return this.payments.refundOrphanOrderPayment(input);
  }

  /** F1 reconciler bookkeeping: count a transient orphan-recovery failure; returns the new attempt count. */
  recordOrphanOrderPaymentRecoveryAttempt(paymentId: number, error: string) {
    return this.payments.recordOrphanRecoveryAttempt(paymentId, error);
  }
}
