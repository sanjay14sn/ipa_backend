import {
  PaymentPayerType,
  PaymentRecordStatus,
  PaymentType,
} from '@shared/enums/domain.enums';
import { PaymentService } from '@billing/application/services/payment.service';

function makeRow(status: PaymentRecordStatus, overrides: Record<string, unknown> = {}) {
  return {
    id: 11,
    payerType: PaymentPayerType.FRANCHISEE,
    franchiseeId: 5,
    courseInstructorId: null,
    franchiseId: 'FR-1',
    type: PaymentType.ORDER_PAYMENT,
    orderId: null,
    agreementId: null,
    receivableItemId: null,
    razorpayOrderId: 'order_9',
    razorpayPaymentId: status === PaymentRecordStatus.Completed ? 'pay_9' : null,
    amount: '250',
    currency: 'INR',
    status,
    paidAt: status === PaymentRecordStatus.Completed ? new Date() : null,
    acquirerData: { studentIds: [1] },
    method: null,
    bank: null,
    wallet: null,
    vpa: null,
    email: null,
    contact: null,
    fee: null,
    tax: null,
    gatewayFeeTaxAmount: null,
    goodsGstAmount: null,
    ...overrides,
  };
}

function makeDeps() {
  const payments = {
    findOneByRazorpayOrderId: jest.fn(),
    findOneByRazorpayOrderIdForUpdate: jest.fn(),
    findById: jest.fn(),
    updateById: jest.fn(),
  };
  const gateway = {
    verifySignature: jest.fn().mockReturnValue(true),
    fetchPayment: jest.fn(),
  };
  const billingEmitter = {
    emitPaymentCaptured: jest.fn().mockResolvedValue(undefined),
  };
  const transactions = {
    run: jest.fn(async (fn: (t: unknown) => Promise<unknown>) => fn({})),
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

describe('PaymentService.applyGatewayCapture', () => {
  it('verifyOrderPayment delegates to applyGatewayCapture after its own checks', async () => {
    const d = makeDeps();
    d.payments.findOneByRazorpayOrderId.mockResolvedValue(
      makeRow(PaymentRecordStatus.Pending),
    );
    const spy = jest
      .spyOn(d.service, 'applyGatewayCapture')
      .mockResolvedValue({ completed: true });

    await expect(
      d.service.verifyOrderPayment({
        razorpayOrderId: 'order_9',
        razorpayPaymentId: 'pay_9',
        signature: 'sig',
        franchiseeId: 5,
      } as any),
    ).resolves.toEqual({ ok: true });

    expect(d.gateway.verifySignature).toHaveBeenCalledWith(
      'order_9',
      'pay_9',
      'sig',
    );
    expect(spy).toHaveBeenCalledWith({
      razorpayOrderId: 'order_9',
      razorpayPaymentId: 'pay_9',
    });
  });

  it('already-Completed verify still re-emits the single captured event without touching the gateway', async () => {
    const d = makeDeps();
    d.payments.findOneByRazorpayOrderId.mockResolvedValue(
      makeRow(PaymentRecordStatus.Completed),
    );

    await expect(
      d.service.verifyOrderPayment({
        razorpayOrderId: 'order_9',
        razorpayPaymentId: 'pay_9',
        signature: 'sig',
        franchiseeId: 5,
      } as any),
    ).resolves.toEqual({ ok: true });

    expect(d.billingEmitter.emitPaymentCaptured).toHaveBeenCalledTimes(1);
    const [event, extras] = d.billingEmitter.emitPaymentCaptured.mock.calls[0];
    expect(event).toMatchObject({ paymentId: 11, franchiseeId: 5 });
    expect(extras).toEqual(
      expect.objectContaining({ ciTrainingIds: null, ciTrainingReceivableId: null }),
    );
    expect(d.gateway.fetchPayment).not.toHaveBeenCalled();
    expect(d.transactions.run).not.toHaveBeenCalled();
  });

  it('webhook path completes a Pending row: lock, complete-patch, ONE captured emit', async () => {
    const d = makeDeps();
    const pendingRow = makeRow(PaymentRecordStatus.Pending);
    d.gateway.fetchPayment.mockResolvedValue({
      status: 'captured',
      method: 'upi',
    });
    d.payments.findOneByRazorpayOrderIdForUpdate.mockResolvedValue(pendingRow);
    d.payments.findById.mockResolvedValue(
      makeRow(PaymentRecordStatus.Completed),
    );

    const out = await d.service.applyGatewayCapture({
      razorpayOrderId: 'order_9',
      razorpayPaymentId: 'pay_9',
    });

    expect(out).toEqual({ completed: true });
    expect(d.payments.updateById).toHaveBeenCalledTimes(1);
    const [id, patch, options] = d.payments.updateById.mock.calls[0];
    expect(id).toBe(11);
    expect(patch).toMatchObject({
      status: PaymentRecordStatus.Completed,
      razorpayPaymentId: 'pay_9',
    });
    expect(options).toEqual(
      expect.objectContaining({ transaction: expect.anything() }),
    );
    expect(d.billingEmitter.emitPaymentCaptured).toHaveBeenCalledTimes(1);
  });

  it('refuses when the gateway does not report captured', async () => {
    const d = makeDeps();
    d.gateway.fetchPayment.mockResolvedValue({ status: 'authorized' });

    await expect(
      d.service.applyGatewayCapture({
        razorpayOrderId: 'order_9',
        razorpayPaymentId: 'pay_9',
      }),
    ).rejects.toThrow('Payment not captured');
    expect(d.payments.updateById).not.toHaveBeenCalled();
    expect(d.billingEmitter.emitPaymentCaptured).not.toHaveBeenCalled();
  });

  it('races safely: row already Completed under the lock still re-emits the captured event', async () => {
    const d = makeDeps();
    const completedRow = makeRow(PaymentRecordStatus.Completed);
    d.gateway.fetchPayment.mockResolvedValue({ status: 'captured' });
    d.payments.findOneByRazorpayOrderIdForUpdate.mockResolvedValue(
      completedRow,
    );
    d.payments.findById.mockResolvedValue(completedRow);

    const out = await d.service.applyGatewayCapture({
      razorpayOrderId: 'order_9',
      razorpayPaymentId: 'pay_9',
    });

    expect(out).toEqual({ completed: true });
    expect(d.payments.updateById).not.toHaveBeenCalled();
    expect(d.billingEmitter.emitPaymentCaptured).toHaveBeenCalledTimes(1);
  });
});
