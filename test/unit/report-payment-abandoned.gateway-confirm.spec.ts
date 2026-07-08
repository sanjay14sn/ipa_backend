import {
  PaymentPayerType,
  PaymentRecordStatus,
  PaymentType,
} from '@shared/enums/domain.enums';
import { PaymentService } from '@billing/application/services/payment.service';

function makePendingRow(overrides: Record<string, unknown> = {}) {
  return {
    id: 21,
    payerType: PaymentPayerType.FRANCHISEE,
    franchiseeId: 5,
    courseInstructorId: null,
    franchiseId: 'FR-1',
    type: PaymentType.ORDER_PAYMENT,
    orderId: null,
    agreementId: null,
    receivableItemId: null,
    razorpayOrderId: 'order_21',
    razorpayPaymentId: null,
    amount: '99',
    currency: 'INR',
    status: PaymentRecordStatus.Pending,
    paidAt: null,
    acquirerData: null,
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

function makeDeps(row: unknown) {
  const payments = {
    findById: jest.fn().mockResolvedValue(row),
    findOneByRazorpayOrderId: jest.fn().mockResolvedValue(row),
    updateById: jest.fn(),
  };
  const gateway = { fetchPaymentsForOrder: jest.fn() };
  const billingEmitter = {
    emitPaymentAbandoned: jest.fn().mockResolvedValue(undefined),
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
  return { payments, gateway, billingEmitter, service };
}

const input = { franchiseeId: 5, paymentId: 21, note: 'closed tab' };

describe('PaymentService.reportPaymentAbandoned gateway confirmation (F22)', () => {
  it('captured at the gateway: blocks the abandon and completes instead', async () => {
    const d = makeDeps(makePendingRow());
    d.gateway.fetchPaymentsForOrder.mockResolvedValue([
      { id: 'pay_x', status: 'captured' },
    ]);
    const captureSpy = jest
      .spyOn(d.service, 'applyGatewayCapture')
      .mockResolvedValue({ completed: true });

    await expect(d.service.reportPaymentAbandoned(input)).resolves.toEqual({
      ok: true,
      updated: false,
      captured: true,
    });

    expect(captureSpy).toHaveBeenCalledWith({
      razorpayOrderId: 'order_21',
      razorpayPaymentId: 'pay_x',
    });
    expect(d.payments.updateById).not.toHaveBeenCalled();
    expect(d.billingEmitter.emitPaymentAbandoned).not.toHaveBeenCalled();
  });

  it('null gateway response (mock/dev): proceeds with the abandon as before', async () => {
    const d = makeDeps(makePendingRow());
    d.gateway.fetchPaymentsForOrder.mockResolvedValue(null);

    await expect(d.service.reportPaymentAbandoned(input)).resolves.toEqual({
      ok: true,
      updated: true,
    });

    expect(d.payments.updateById).toHaveBeenCalledTimes(1);
    const [, patch] = d.payments.updateById.mock.calls[0];
    expect((patch as { status: string }).status).toBe(
      PaymentRecordStatus.Failed,
    );
    expect(d.billingEmitter.emitPaymentAbandoned).toHaveBeenCalledTimes(1);
  });

  it('authorized at the gateway: leaves the row Pending', async () => {
    const d = makeDeps(makePendingRow());
    d.gateway.fetchPaymentsForOrder.mockResolvedValue([
      { id: 'pay_y', status: 'authorized' },
    ]);

    await expect(d.service.reportPaymentAbandoned(input)).resolves.toEqual({
      ok: true,
      updated: false,
    });

    expect(d.payments.updateById).not.toHaveBeenCalled();
    expect(d.billingEmitter.emitPaymentAbandoned).not.toHaveBeenCalled();
  });

  it('all attempts failed at the gateway: abandons (genuine failure keeps existing behavior)', async () => {
    const d = makeDeps(makePendingRow());
    d.gateway.fetchPaymentsForOrder.mockResolvedValue([
      { id: 'pay_z', status: 'failed' },
    ]);

    await expect(d.service.reportPaymentAbandoned(input)).resolves.toEqual({
      ok: true,
      updated: true,
    });
    expect(d.payments.updateById).toHaveBeenCalledTimes(1);
    expect(d.billingEmitter.emitPaymentAbandoned).toHaveBeenCalledTimes(1);
  });

  it('already-settled rows never consult the gateway (idempotent no-op)', async () => {
    const d = makeDeps(
      makePendingRow({
        status: PaymentRecordStatus.Completed,
        razorpayPaymentId: 'pay_done',
      }),
    );

    await expect(d.service.reportPaymentAbandoned(input)).resolves.toEqual({
      ok: true,
      updated: false,
    });
    expect(d.gateway.fetchPaymentsForOrder).not.toHaveBeenCalled();
    expect(d.payments.updateById).not.toHaveBeenCalled();
  });
});
