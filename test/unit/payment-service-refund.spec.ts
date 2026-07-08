import {
  PaymentPayerType,
  PaymentRecordStatus,
  PaymentType,
} from '@shared/enums/domain.enums';
import { PaymentService } from '@billing/application/services/payment.service';
import { FranchiseePayment } from '@billing/infrastructure/persistence/franchisee-payment.model';

function makePaymentRow(
  overrides: Partial<{
    id: number;
    status: PaymentRecordStatus;
    acquirerData: Record<string, unknown> | null;
    razorpayPaymentId: string | null;
    amount: number;
    orderId: number;
    franchiseeId: number | null;
  }> = {},
) {
  const {
    id = 1,
    status = PaymentRecordStatus.Completed,
    acquirerData = null,
    razorpayPaymentId = 'pay_123',
    amount = 10,
    orderId = 42,
    franchiseeId = 7,
  } = overrides;
  return {
    id,
    franchiseeId,
    payerType: PaymentPayerType.FRANCHISEE,
    courseInstructorId: null,
    franchiseId: 'fr',
    type: PaymentType.ORDER_PAYMENT,
    orderId,
    agreementId: null,
    receivableItemId: null,
    razorpayOrderId: 'ord_1',
    razorpayPaymentId,
    amount,
    currency: 'INR',
    status,
    paidAt: new Date(),
    acquirerData,
    method: null,
    bank: null,
    wallet: null,
    vpa: null,
    email: null,
    contact: null,
    fee: null,
    tax: null,
  } as unknown as FranchiseePayment;
}

describe('PaymentService.refundCompletedOrderPaymentForOrder', () => {
  const transactions = {
    run: jest.fn(async <T,>(fn: (t: unknown) => Promise<T>) => fn({})),
  };

  const findCompletedOrderPaymentForUpdate = jest.fn();
  // The settle phase re-locks by row id (the row identity is known from
  // phase 1) rather than re-resolving via the orderId matcher.
  const findByIdForUpdate = jest.fn();
  const updateById = jest.fn();
  const refundPayment = jest.fn();

  const payments = {
    findCompletedOrderPaymentForUpdate,
    findByIdForUpdate,
    updateById,
  };

  const gateway = { refundPayment };

  // A completed refund now publishes BILLING_PAYMENT_REFUNDED via the emitter.
  const billingEmitter = { emitPaymentRefunded: jest.fn() };

  const service = new PaymentService(
    payments as any,
    {} as any,
    {} as any,
    gateway as any,
    billingEmitter as any,
    transactions as any,
  );

  beforeEach(() => {
    jest.clearAllMocks();
    transactions.run.mockImplementation(async <T,>(fn: (t: unknown) => Promise<T>) => fn({}));
  });

  it('happy path: Refunding → Razorpay → Refunded', async () => {
    const row = makePaymentRow() as FranchiseePayment;
    findCompletedOrderPaymentForUpdate.mockImplementation(async () => row);
    findByIdForUpdate.mockImplementation(async () => row);
    updateById.mockImplementation((_id, patch: { status?: PaymentRecordStatus; acquirerData?: unknown }) => {
      if (patch.status != null) (row as any).status = patch.status;
      if (patch.acquirerData !== undefined) {
        (row as any).acquirerData = patch.acquirerData;
      }
    });
    refundPayment.mockResolvedValue({
      id: 'rfnd_1',
      status: 'processed',
      amount: 1000,
    });

    const out = await service.refundCompletedOrderPaymentForOrder({
      orderId: 42,
      franchiseeId: 7,
      reason: 'cancel',
    });

    expect(out).toEqual({ refunded: true, paymentId: 1 });
    expect(refundPayment).toHaveBeenCalledTimes(1);
    expect(refundPayment).toHaveBeenCalledWith(
      'pay_123',
      1000,
      expect.objectContaining({
        reason: 'cancel',
        orderId: '42',
        paymentId: '1',
      }),
      expect.objectContaining({ idempotencyKey: expect.stringMatching(/^refund_order_42_/) }),
    );
    expect(findCompletedOrderPaymentForUpdate).toHaveBeenCalled();
    expect(updateById).toHaveBeenCalled();
    const statuses = updateById.mock.calls.map((c) => (c[1] as { status: string }).status);
    expect(statuses).toContain(PaymentRecordStatus.Refunding);
    expect(statuses).toContain(PaymentRecordStatus.Refunded);
  });

  it('Razorpay failure: marks RefundFailed and rethrows', async () => {
    const row = makePaymentRow() as FranchiseePayment;
    findCompletedOrderPaymentForUpdate.mockImplementation(async () => row);
    findByIdForUpdate.mockImplementation(async () => row);
    updateById.mockImplementation((_id, patch: { status?: PaymentRecordStatus; acquirerData?: unknown }) => {
      if (patch.status != null) (row as any).status = patch.status;
      if (patch.acquirerData !== undefined) {
        (row as any).acquirerData = patch.acquirerData;
      }
    });
    refundPayment.mockRejectedValue(new Error('rz down'));

    await expect(
      service.refundCompletedOrderPaymentForOrder({
        orderId: 42,
        franchiseeId: 7,
        reason: 'cancel',
      }),
    ).rejects.toThrow('rz down');

    const failedPatch = updateById.mock.calls.find(
      (c) => (c[1] as { status: string }).status === PaymentRecordStatus.RefundFailed,
    );
    expect(failedPatch).toBeDefined();
  });

  it('idempotent: already Refunded → no refund call', async () => {
    const row = makePaymentRow({ status: PaymentRecordStatus.Refunded });
    findCompletedOrderPaymentForUpdate.mockResolvedValue(row);

    const out = await service.refundCompletedOrderPaymentForOrder({
      orderId: 42,
      franchiseeId: 7,
      reason: 'cancel',
    });

    expect(out).toEqual({ refunded: false, paymentId: 1 });
    expect(refundPayment).not.toHaveBeenCalled();
    expect(updateById).not.toHaveBeenCalled();
  });

  it('concurrent-style: already Refunding with key → still completes refund', async () => {
    const row = makePaymentRow({
      status: PaymentRecordStatus.Refunding,
      acquirerData: {
        refundIdempotencyKey: 'stable-key',
        refundingAt: '2020-01-01T00:00:00.000Z',
      },
    });
    findCompletedOrderPaymentForUpdate.mockResolvedValue(row);
    findByIdForUpdate.mockResolvedValue(row);
    refundPayment.mockResolvedValue({ id: 'rf', status: 'processed', amount: 1000 });

    const out = await service.refundCompletedOrderPaymentForOrder({
      orderId: 42,
      franchiseeId: 7,
      reason: 'cancel',
    });

    expect(out.refunded).toBe(true);
    expect(refundPayment).toHaveBeenCalledWith(
      'pay_123',
      1000,
      expect.any(Object),
      expect.objectContaining({ idempotencyKey: 'stable-key' }),
    );
    const refundingUpdates = updateById.mock.calls.filter(
      (c) => (c[1] as { status: string }).status === PaymentRecordStatus.Refunding,
    );
    expect(refundingUpdates.length).toBe(0);
    expect(refundPayment).toHaveBeenCalledTimes(1);
  });
});
