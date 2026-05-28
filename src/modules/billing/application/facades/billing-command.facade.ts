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
}
