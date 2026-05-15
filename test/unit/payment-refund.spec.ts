import {
  PaymentPayerType,
  PaymentRecordStatus,
  PaymentType,
} from '@shared/enums/domain.enums';
import {
  FranchiseePaymentEntity,
  FranchiseePaymentProps,
} from '@billing/domain/entities/franchisee-payment.entity';
import { PaymentAlreadySettledError } from '@billing/billing.errors';

function baseProps(overrides: Partial<FranchiseePaymentProps> = {}): FranchiseePaymentProps {
  return {
    id: 1,
    payerType: PaymentPayerType.FRANCHISEE,
    franchiseeId: 2,
    courseInstructorId: null,
    franchiseId: 'fr-1',
    type: PaymentType.ORDER_PAYMENT,
    orderId: 10,
    agreementId: null,
    receivableItemId: null,
    razorpayOrderId: 'rz_ord',
    razorpayPaymentId: 'rz_pay',
    amount: 100,
    currency: 'INR',
    status: PaymentRecordStatus.Completed,
    paidAt: new Date(),
    acquirerData: null,
    method: null,
    bank: null,
    wallet: null,
    vpa: null,
    email: null,
    contact: null,
    fee: null,
    tax: null,
    ...overrides,
  };
}

describe('FranchiseePaymentEntity refund transitions', () => {
  describe('markRefunding', () => {
    it('Completed → Refunding with idempotency metadata', () => {
      const e = FranchiseePaymentEntity.reconstitute(baseProps());
      const next = e.markRefunding('key-1');
      expect(next).not.toBe(e);
      expect(next.status).toBe(PaymentRecordStatus.Refunding);
      expect((next.acquirerData as Record<string, unknown>)?.refundIdempotencyKey).toBe(
        'key-1',
      );
    });

    it('Refunding → Refunding (idempotent, same reference)', () => {
      const e = FranchiseePaymentEntity.reconstitute(
        baseProps({
          status: PaymentRecordStatus.Refunding,
          acquirerData: { refundIdempotencyKey: 'k', refundingAt: '2020-01-01T00:00:00.000Z' },
        }),
      );
      const next = e.markRefunding('other');
      expect(next).toBe(e);
    });

    it('Refunded → Refunded (idempotent, same reference)', () => {
      const e = FranchiseePaymentEntity.reconstitute(
        baseProps({ status: PaymentRecordStatus.Refunded }),
      );
      expect(e.markRefunding('x')).toBe(e);
    });

    it('Pending → throws', () => {
      const e = FranchiseePaymentEntity.reconstitute(
        baseProps({ status: PaymentRecordStatus.Pending }),
      );
      expect(() => e.markRefunding('k')).toThrow(PaymentAlreadySettledError);
    });

    it('Failed → throws', () => {
      const e = FranchiseePaymentEntity.reconstitute(
        baseProps({ status: PaymentRecordStatus.Failed }),
      );
      expect(() => e.markRefunding('k')).toThrow(PaymentAlreadySettledError);
    });

    it('RefundFailed → Refunding (retry)', () => {
      const e = FranchiseePaymentEntity.reconstitute(
        baseProps({
          status: PaymentRecordStatus.RefundFailed,
          acquirerData: { refundFailure: { error: 'x', failedAt: 't' } },
        }),
      );
      const next = e.markRefunding('retry-key');
      expect(next.status).toBe(PaymentRecordStatus.Refunding);
      expect((next.acquirerData as Record<string, unknown>)?.refundIdempotencyKey).toBe(
        'retry-key',
      );
    });
  });

  describe('markRefundFailed', () => {
    it('Refunding → RefundFailed stores error', () => {
      const e = FranchiseePaymentEntity.reconstitute(
        baseProps({
          status: PaymentRecordStatus.Refunding,
          acquirerData: { refundIdempotencyKey: 'k', refundingAt: 't' },
        }),
      );
      const next = e.markRefundFailed('gateway down');
      expect(next.status).toBe(PaymentRecordStatus.RefundFailed);
      const failure = (next.acquirerData as { refundFailure?: { error: string } })
        ?.refundFailure;
      expect(failure?.error).toBe('gateway down');
    });

    it('Completed → markRefundFailed throws', () => {
      const e = FranchiseePaymentEntity.reconstitute(baseProps());
      expect(() => e.markRefundFailed('x')).toThrow(PaymentAlreadySettledError);
    });
  });

  describe('markRefunded', () => {
    it('Completed → Refunded', () => {
      const e = FranchiseePaymentEntity.reconstitute(baseProps());
      const next = e.markRefunded({
        id: 'rf_1',
        reason: 'cancel',
        amount: 10000,
        status: 'processed',
      });
      expect(next.status).toBe(PaymentRecordStatus.Refunded);
    });

    it('Refunding → Refunded', () => {
      const e = FranchiseePaymentEntity.reconstitute(
        baseProps({
          status: PaymentRecordStatus.Refunding,
          acquirerData: { refundIdempotencyKey: 'k', refundingAt: 't' },
        }),
      );
      const next = e.markRefunded({
        id: 'rf_2',
        reason: 'cancel',
        amount: 10000,
      });
      expect(next.status).toBe(PaymentRecordStatus.Refunded);
    });
  });
});
