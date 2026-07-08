import { Injectable } from "@nestjs/common";
import { PaymentService } from "../services/payment.service";

@Injectable()
export class BillingCommandFacade {
  constructor(private readonly payments: PaymentService) {}

  initiateCourseInstructorTrainingPayment(input: {
    courseInstructorId: number;
    franchiseeId: number;
    franchiseId: string;
    amount: number;
    ciTrainingReceivableId: number;
    currency?: string;
  }) {
    return this.payments.initiateCourseInstructorTrainingPayment(input);
  }

  getPendingCourseInstructorTrainingPayment(input: {
    paymentId: number;
    courseInstructorId: number;
    franchiseeId: number;
    franchiseId: string;
    amount: number;
    ciTrainingReceivableId: number;
  }) {
    return this.payments.getPendingCourseInstructorTrainingPayment(input);
  }

  abandonCourseInstructorTrainingPayment(input: {
    courseInstructorId: number;
    paymentId: number;
    note: string;
  }) {
    return this.payments.abandonCourseInstructorTrainingPayment(input);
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
