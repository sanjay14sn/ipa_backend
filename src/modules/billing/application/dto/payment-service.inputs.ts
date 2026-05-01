import { PaymentPayerType, PaymentType } from '@shared/enums/domain.enums';

export interface InitiatePaymentInput {
  payerType: PaymentPayerType;
  franchiseeId?: number | null;
  courseInstructorId?: number | null;
  franchiseId: string | null;
  type: PaymentType;
  amount: number;
  currency?: string;
  orderId?: number | null;
  agreementId?: number | null;
  receivableItemId?: number | null;
  acquirerData?: Record<string, unknown> | null;
}

export interface InitiateAgreementPaymentInput {
  franchiseeId: number;
  agreementId: number;
}

export interface InitiateReceivableItemPaymentInput {
  franchiseeId: number;
  agreementId: number;
}

export interface VerifyOrderPaymentInput {
  razorpayOrderId: string;
  razorpayPaymentId: string;
  signature: string;
  franchiseeId?: number | null;
  courseInstructorId?: number | null;
}

export interface ReportPaymentAbandonedInput {
  franchiseeId?: number | null;
  courseInstructorId?: number | null;
  paymentId?: number;
  razorpayOrderId?: string;
  note?: string;
}
