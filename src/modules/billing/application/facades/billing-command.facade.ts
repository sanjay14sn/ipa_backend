import { Injectable } from '@nestjs/common';
import { PaymentService } from '../services/payment.service';

@Injectable()
export class BillingCommandFacade {
  constructor(private readonly payments: PaymentService) {}

  initiateCourseInstructorTrainingPayment(input: {
    courseInstructorId: number;
    franchiseeId: number;
    franchiseId: string;
    amount: number;
    packagePurchaseId: number;
    packageIds: number[];
    currency?: string;
  }) {
    return this.payments.initiateCourseInstructorTrainingPayment(input);
  }
}
