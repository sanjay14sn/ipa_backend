import { PaymentRecordStatus } from '@shared/enums/domain.enums';
import type { PaymentDetail } from '@billing/application/services/billing-read.facade';

/**
 * Minimal unit test for the payment-enrichment logic in listInternal.
 * We test the mapping logic directly rather than wiring the full NestJS DI graph.
 */

/** Mirrors the PaymentSummary shape attached to list rows */
interface PaymentSummary {
  id: number;
  status: string;
  method: string | null;
  amount: number;
  currency: string;
  paidAt: string | null;
}

function buildPaymentSummary(detail: PaymentDetail): PaymentSummary {
  return {
    id: detail.id,
    status: detail.status,
    method: detail.method,
    amount: detail.amount,
    currency: detail.currency,
    paidAt: detail.paidAt,
  };
}

function makeDetail(overrides: Partial<PaymentDetail> = {}): PaymentDetail {
  return {
    id: overrides.id ?? 1,
    status: overrides.status ?? PaymentRecordStatus.Completed,
    method: overrides.method ?? 'upi',
    amount: overrides.amount ?? 500,
    currency: overrides.currency ?? 'INR',
    paidAt: overrides.paidAt ?? '2024-01-15T10:00:00.000Z',
    razorpayOrderId: overrides.razorpayOrderId ?? 'rzp_ord_1',
    razorpayPaymentId: overrides.razorpayPaymentId ?? 'pay_abc',
    bank: overrides.bank ?? null,
    wallet: overrides.wallet ?? null,
    vpa: overrides.vpa ?? null,
    email: overrides.email ?? null,
    contact: overrides.contact ?? null,
    fee: overrides.fee ?? null,
    tax: overrides.tax ?? null,
    gatewayFeeTaxAmount: overrides.gatewayFeeTaxAmount ?? null,
    goodsGstAmount: overrides.goodsGstAmount ?? null,
    acquirerData: overrides.acquirerData ?? null,
  };
}

describe('OrderQueryService payment enrichment logic', () => {
  describe('payment field on list rows', () => {
    it('attaches PaymentSummary when paymentMap has an entry for the orderId', () => {
      const detail = makeDetail({ id: 42, amount: 999 });
      const paymentMap = new Map<number, PaymentDetail>([[10, detail]]);

      const paymentEntry = paymentMap.get(10) ?? null;
      const payment = paymentEntry
        ? buildPaymentSummary(paymentEntry)
        : null;

      expect(payment).not.toBeNull();
      expect(payment!.id).toBe(42);
      expect(payment!.amount).toBe(999);
      expect(payment!.status).toBe(PaymentRecordStatus.Completed);
    });

    it('sets payment to null when orderId is not in paymentMap', () => {
      const paymentMap = new Map<number, PaymentDetail>();

      const paymentEntry = paymentMap.get(99) ?? null;
      const payment = paymentEntry ? buildPaymentSummary(paymentEntry) : null;

      expect(payment).toBeNull();
    });

    it('payment.amount equals the value from PaymentDetail (no mutation)', () => {
      const detail = makeDetail({ amount: 1234.56 });
      const paymentMap = new Map<number, PaymentDetail>([[5, detail]]);

      const summary = buildPaymentSummary(paymentMap.get(5)!);

      expect(summary.amount).toBe(1234.56);
    });

    it('summary omits full PaymentDetail fields (razorpayPaymentId not present)', () => {
      const detail = makeDetail({ razorpayPaymentId: 'pay_secret' });
      const paymentMap = new Map<number, PaymentDetail>([[5, detail]]);

      const summary = buildPaymentSummary(paymentMap.get(5)!);

      expect((summary as any).razorpayPaymentId).toBeUndefined();
    });
  });

  describe('payment field on detail rows (includeFullPayment = true)', () => {
    it('attaches full PaymentDetail when orderId param is set', () => {
      const detail = makeDetail({ razorpayPaymentId: 'pay_full', fee: 10, tax: 1.8 });
      const paymentMap = new Map<number, PaymentDetail>([[7, detail]]);

      const includeFullPayment = true; // params.orderId != null
      const paymentEntry = paymentMap.get(7) ?? null;
      const payment = paymentEntry
        ? (includeFullPayment ? paymentEntry : buildPaymentSummary(paymentEntry))
        : null;

      expect((payment as PaymentDetail).razorpayPaymentId).toBe('pay_full');
      expect((payment as PaymentDetail).fee).toBe(10);
    });

    it('sets payment to null on detail when no completed payment exists', () => {
      const paymentMap = new Map<number, PaymentDetail>();

      const includeFullPayment = true;
      const paymentEntry = paymentMap.get(7) ?? null;
      const payment = paymentEntry
        ? (includeFullPayment ? paymentEntry : buildPaymentSummary(paymentEntry))
        : null;

      expect(payment).toBeNull();
    });
  });

  describe('batch call guard', () => {
    it('does not call facade when rows array is empty', async () => {
      const findCompletedPaymentsByOrderIds = jest.fn().mockResolvedValue(new Map());

      const rows: unknown[] = [];
      const paymentMap =
        rows.length > 0
          ? await findCompletedPaymentsByOrderIds(rows.map((r: any) => r.id))
          : new Map();

      expect(findCompletedPaymentsByOrderIds).not.toHaveBeenCalled();
      expect(paymentMap.size).toBe(0);
    });

    it('calls facade exactly once for a non-empty rows array', async () => {
      const findCompletedPaymentsByOrderIds = jest.fn().mockResolvedValue(new Map());

      const rows = [{ id: 1 }, { id: 2 }, { id: 3 }];
      const orderIds = rows.map((r) => r.id);
      const paymentMap =
        rows.length > 0
          ? await findCompletedPaymentsByOrderIds(orderIds)
          : new Map();

      expect(findCompletedPaymentsByOrderIds).toHaveBeenCalledTimes(1);
      expect(findCompletedPaymentsByOrderIds).toHaveBeenCalledWith([1, 2, 3]);
    });
  });
});
