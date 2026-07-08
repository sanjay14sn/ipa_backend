import {
  PaymentPayerType,
  PaymentRecordStatus,
  PaymentType,
} from '@shared/enums/domain.enums';
import { PaymentService } from '@billing/application/services/payment.service';
import { BillingPaymentRefundedEvent } from '@shared/events/domain-events.classes';
import { FranchiseePayment } from '@billing/infrastructure/persistence/franchisee-payment.model';

function makePaymentRow(
  overrides: Partial<{
    id: number;
    status: PaymentRecordStatus;
    acquirerData: Record<string, unknown> | null;
    razorpayPaymentId: string | null;
    amount: number;
    orderId: number | null;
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

function makeDeps(row: FranchiseePayment) {
  const applyPatch = (
    _id: number,
    patch: { status?: PaymentRecordStatus; acquirerData?: unknown },
  ) => {
    if (patch.status != null) (row as any).status = patch.status;
    if (patch.acquirerData !== undefined) {
      (row as any).acquirerData = patch.acquirerData;
    }
  };
  const payments = {
    findCompletedOrderPaymentForUpdate: jest.fn(async () => row),
    findByIdForUpdate: jest.fn(async () => row),
    updateById: jest.fn(applyPatch),
  };
  const gateway = { refundPayment: jest.fn() };
  const billingEmitter = {
    emitPaymentRefunded: jest.fn().mockResolvedValue(undefined),
  };
  const transactions = {
    run: jest.fn(async <T,>(fn: (t: unknown) => Promise<T>) => fn({ t: true })),
  };
  const service = new PaymentService(
    payments as any,
    {} as any,
    {} as any,
    gateway as any,
    billingEmitter as any,
    transactions as any,
  );
  return { payments, gateway, billingEmitter, transactions, service };
}

describe('PaymentService refund phases (beginRefund / settleRefund)', () => {
  it('reuses the persisted idempotency key for a RefundFailed retry (double-refund fix)', async () => {
    const row = makePaymentRow({
      status: PaymentRecordStatus.RefundFailed,
      acquirerData: {
        refundIdempotencyKey: 'stable-key',
        refundFailure: { error: 'x', failedAt: 't' },
      },
    });
    const d = makeDeps(row);
    d.gateway.refundPayment.mockResolvedValue({
      id: 'rf_1',
      status: 'processed',
      amount: 1000,
    });

    const out = await d.service.refundCompletedOrderPaymentForOrder({
      orderId: 42,
      franchiseeId: 7,
      reason: 'retry',
    });

    expect(out).toEqual({ refunded: true, paymentId: 1 });
    expect(d.gateway.refundPayment).toHaveBeenCalledWith(
      'pay_123',
      1000,
      expect.any(Object),
      expect.objectContaining({ idempotencyKey: 'stable-key' }),
    );
  });

  it("gateway 'pending' stays Refunding, stores refundGatewayId and publishes nothing", async () => {
    const row = makePaymentRow();
    const d = makeDeps(row);
    d.gateway.refundPayment.mockResolvedValue({ id: 'rf_9', status: 'pending' });

    const out = await d.service.refundCompletedOrderPaymentForOrder({
      orderId: 42,
      franchiseeId: 7,
      reason: 'cancel',
    });

    expect(out).toEqual({ refunded: false, paymentId: 1 });
    expect((row as any).status).toBe(PaymentRecordStatus.Refunding);
    expect(((row as any).acquirerData as Record<string, unknown>).refundGatewayId).toBe(
      'rf_9',
    );
    const statuses = d.payments.updateById.mock.calls.map(
      (c) => (c[1] as { status?: string }).status,
    );
    expect(statuses).not.toContain(PaymentRecordStatus.Refunded);
    expect(d.billingEmitter.emitPaymentRefunded).not.toHaveBeenCalled();
  });

  it("gateway 'processed' marks Refunded and publishes BILLING_PAYMENT_REFUNDED in the completion txn", async () => {
    const row = makePaymentRow();
    const d = makeDeps(row);
    d.gateway.refundPayment.mockResolvedValue({
      id: 'rf_2',
      status: 'processed',
      amount: 1000,
    });

    const out = await d.service.refundCompletedOrderPaymentForOrder({
      orderId: 42,
      franchiseeId: 7,
      reason: 'cancel',
    });

    expect(out).toEqual({ refunded: true, paymentId: 1 });
    expect((row as any).status).toBe(PaymentRecordStatus.Refunded);
    expect(d.billingEmitter.emitPaymentRefunded).toHaveBeenCalledTimes(1);
    const [event, options] = d.billingEmitter.emitPaymentRefunded.mock.calls[0];
    expect(event).toBeInstanceOf(BillingPaymentRefundedEvent);
    expect(event).toMatchObject({
      paymentId: 1,
      orderId: 42,
      refundId: 'rf_2',
      amount: 1000,
    });
    expect(options).toEqual(
      expect.objectContaining({ transaction: expect.anything() }),
    );
  });

  it('gateway failure marks RefundFailed and the public composition rethrows', async () => {
    const row = makePaymentRow();
    const d = makeDeps(row);
    d.gateway.refundPayment.mockRejectedValue(new Error('rz down'));

    await expect(
      d.service.refundCompletedOrderPaymentForOrder({
        orderId: 42,
        franchiseeId: 7,
        reason: 'cancel',
      }),
    ).rejects.toThrow('rz down');

    expect((row as any).status).toBe(PaymentRecordStatus.RefundFailed);
    expect(d.billingEmitter.emitPaymentRefunded).not.toHaveBeenCalled();
  });

  it('beginRefund mints a payment-keyed idempotency key when no orderId is in play', async () => {
    const row = makePaymentRow({ orderId: null });
    const d = makeDeps(row);

    const result = await d.service.beginRefund({
      paymentRowId: 1,
      franchiseeId: null,
      reason: 'orphan',
      transaction: {} as any,
    });

    expect(result.kind).toBe('proceed');
    expect((result as any).idempotencyKey).toMatch(/^refund_payment_1_/);
    expect(d.payments.findByIdForUpdate).toHaveBeenCalled();
  });

  it('applyGatewayRefundOutcome: Refunding → Refunded on processed (publishes), no-op on terminal states', async () => {
    const row = makePaymentRow({
      status: PaymentRecordStatus.Refunding,
      acquirerData: { refundIdempotencyKey: 'k', refundGatewayId: 'rf_7' },
    });
    const d = makeDeps(row);
    d.payments.findByIdForUpdate = jest.fn();
    (d.payments as any).findOneByRazorpayPaymentIdForUpdate = jest.fn(
      async () => row,
    );

    const applied = await d.service.applyGatewayRefundOutcome({
      refundId: 'rf_7',
      razorpayPaymentId: 'pay_123',
      outcome: 'processed',
    });
    expect(applied).toEqual({ applied: true });
    expect((row as any).status).toBe(PaymentRecordStatus.Refunded);
    expect(d.billingEmitter.emitPaymentRefunded).toHaveBeenCalledTimes(1);

    // Terminal now — a late redelivery must not regress or double-publish.
    const again = await d.service.applyGatewayRefundOutcome({
      refundId: 'rf_7',
      razorpayPaymentId: 'pay_123',
      outcome: 'failed',
    });
    expect(again).toEqual({ applied: false });
    expect((row as any).status).toBe(PaymentRecordStatus.Refunded);
    expect(d.billingEmitter.emitPaymentRefunded).toHaveBeenCalledTimes(1);
  });
});
