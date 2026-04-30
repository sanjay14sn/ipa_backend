import { PaymentType } from '@shared/enums/domain.enums';

export interface InitiatePaymentInput {
  franchiseeId: number;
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
  franchiseeId: number;
}

export interface ReportPaymentAbandonedInput {
  franchiseeId: number;
  paymentId?: number;
  razorpayOrderId?: string;
  note?: string;
}
