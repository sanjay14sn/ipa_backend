import { PaymentRecordStatus, PaymentType, PaymentPayerType } from '@shared/enums/domain.enums';
import { BillingReadFacade } from '@billing/application/services/billing-read.facade';
import { FranchiseePayment } from '@billing/infrastructure/persistence/franchisee-payment.model';

function makePaymentRow(overrides: Partial<{
  id: number;
  orderId: number | null;
  status: PaymentRecordStatus;
  method: string | null;
  amount: number;
  currency: string;
  paidAt: Date | null;
  razorpayOrderId: string;
  razorpayPaymentId: string | null;
  bank: string | null;
  wallet: string | null;
  vpa: string | null;
  email: string | null;
  contact: string | null;
  fee: number | null;
  tax: number | null;
  acquirerData: Record<string, unknown> | null;
}> = {}): FranchiseePayment {
  return {
    id: overrides.id ?? 1,
    franchiseeId: 7,
    payerType: PaymentPayerType.FRANCHISEE,
    courseInstructorId: null,
    franchiseId: 'fr-1',
    type: PaymentType.ORDER_PAYMENT,
    orderId: overrides.orderId !== undefined ? overrides.orderId : 10,
    agreementId: null,
    receivableItemId: null,
    razorpayOrderId: overrides.razorpayOrderId ?? 'rzp_ord_1',
    razorpayPaymentId: overrides.razorpayPaymentId ?? 'pay_abc',
    amount: overrides.amount ?? 500,
    currency: overrides.currency ?? 'INR',
    status: overrides.status ?? PaymentRecordStatus.Completed,
    method: overrides.method !== undefined ? overrides.method : 'upi',
    bank: overrides.bank ?? null,
    wallet: overrides.wallet ?? null,
    vpa: overrides.vpa ?? null,
    email: overrides.email ?? null,
    contact: overrides.contact ?? null,
    fee: overrides.fee ?? null,
    tax: overrides.tax ?? null,
    acquirerData: overrides.acquirerData ?? null,
    paidAt: overrides.paidAt ?? new Date('2024-01-15T10:00:00Z'),
  } as unknown as FranchiseePayment;
}

describe('BillingReadFacade.findCompletedPaymentsByOrderIds', () => {
  const findByOrderIds = jest.fn<Promise<FranchiseePayment[]>, [number[]]>();

  const payments = { findByOrderIds };

  const facade = new BillingReadFacade(
    payments as any,
    {} as any,
  );

  beforeEach(() => jest.clearAllMocks());

  it('returns empty Map without querying DB when orderIds is empty', async () => {
    const result = await facade.findCompletedPaymentsByOrderIds([]);
    expect(result.size).toBe(0);
    expect(findByOrderIds).not.toHaveBeenCalled();
  });

  it('returns a Map keyed by orderId for completed payments', async () => {
    findByOrderIds.mockResolvedValue([
      makePaymentRow({ id: 1, orderId: 10, status: PaymentRecordStatus.Completed }),
      makePaymentRow({ id: 2, orderId: 20, status: PaymentRecordStatus.Refunded }),
    ]);

    const result = await facade.findCompletedPaymentsByOrderIds([10, 20]);

    expect(result.size).toBe(2);
    expect(result.has(10)).toBe(true);
    expect(result.has(20)).toBe(true);
    expect(result.get(10)!.id).toBe(1);
    expect(result.get(20)!.id).toBe(2);
  });

  it('Map keys are a subset of input orderIds (no out-of-scope payments)', async () => {
    findByOrderIds.mockResolvedValue([
      makePaymentRow({ id: 1, orderId: 10 }),
    ]);

    const result = await facade.findCompletedPaymentsByOrderIds([10, 99]);

    for (const key of result.keys()) {
      expect([10, 99]).toContain(key);
    }
  });

  it('keeps only the most recent payment per order (first row wins — sorted DESC by paidAt)', async () => {
    const older = makePaymentRow({ id: 2, orderId: 10, paidAt: new Date('2024-01-01T00:00:00Z') });
    const newer = makePaymentRow({ id: 1, orderId: 10, paidAt: new Date('2024-06-01T00:00:00Z') });
    // Repository returns DESC by paidAt, so newer comes first
    findByOrderIds.mockResolvedValue([newer, older]);

    const result = await facade.findCompletedPaymentsByOrderIds([10]);

    expect(result.get(10)!.id).toBe(1); // newer wins
  });

  it('skips rows where orderId is null', async () => {
    findByOrderIds.mockResolvedValue([
      makePaymentRow({ id: 1, orderId: null }),
    ]);

    const result = await facade.findCompletedPaymentsByOrderIds([10]);

    expect(result.size).toBe(0);
  });

  it('converts amount to Number and paidAt to ISO string', async () => {
    const paidAt = new Date('2024-03-10T08:30:00Z');
    findByOrderIds.mockResolvedValue([
      makePaymentRow({ id: 1, orderId: 10, amount: 1234.56, paidAt }),
    ]);

    const result = await facade.findCompletedPaymentsByOrderIds([10]);
    const detail = result.get(10)!;

    expect(detail.amount).toBe(1234.56);
    expect(detail.paidAt).toBe(paidAt.toISOString());
  });

  it('serializes null optional fields as null (not omitted)', async () => {
    findByOrderIds.mockResolvedValue([
      makePaymentRow({ id: 1, orderId: 10, method: null, bank: null, fee: null, tax: null }),
    ]);

    const result = await facade.findCompletedPaymentsByOrderIds([10]);
    const detail = result.get(10)!;

    expect(detail.method).toBeNull();
    expect(detail.bank).toBeNull();
    expect(detail.fee).toBeNull();
    expect(detail.tax).toBeNull();
  });
});
