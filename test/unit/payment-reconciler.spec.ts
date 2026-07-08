import {
  PaymentPayerType,
  PaymentRecordStatus,
  PaymentType,
} from '@shared/enums/domain.enums';
import { DomainEvent } from '@shared/events/domain-events.enum';
import { PaymentReconcilerService } from '@billing/application/services/payment-reconciler.service';
import { OrphanOrderPaymentReconcilerService } from '@order-management/application/services/orphan-order-payment-reconciler.service';

const HOUR = 60 * 60 * 1000;

function makeRow(overrides: Record<string, unknown> = {}) {
  return {
    id: 1,
    payerType: PaymentPayerType.FRANCHISEE,
    franchiseeId: 5,
    courseInstructorId: null,
    franchiseId: 'FR-1',
    type: PaymentType.ORDER_PAYMENT,
    orderId: null,
    agreementId: null,
    receivableItemId: null,
    razorpayOrderId: 'order_1',
    razorpayPaymentId: null,
    amount: '100',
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
    createdAt: new Date(Date.now() - HOUR),
    ...overrides,
  };
}

function makeDeps() {
  const payments = {
    findStalePendingPayments: jest.fn().mockResolvedValue([]),
    findStuckRefunds: jest.fn().mockResolvedValue([]),
    updateById: jest.fn(),
  };
  const gateway = {
    fetchPaymentsForOrder: jest.fn(),
    fetchRefund: jest.fn(),
  };
  const paymentService = {
    applyGatewayCapture: jest.fn().mockResolvedValue({ completed: true }),
    applyGatewayRefundOutcome: jest.fn().mockResolvedValue({ applied: true }),
    redriveRefund: jest.fn().mockResolvedValue({ refunded: true, paymentId: 1 }),
  };
  const billingEmitter = {
    emitPaymentAbandoned: jest.fn().mockResolvedValue(undefined),
  };
  const service = new PaymentReconcilerService(
    payments as any,
    gateway as any,
    paymentService as any,
    billingEmitter as any,
  );
  return { payments, gateway, paymentService, billingEmitter, service };
}

describe('PaymentReconcilerService stale-Pending sweep', () => {
  it('completes a Pending row that is captured at the gateway', async () => {
    const d = makeDeps();
    d.payments.findStalePendingPayments.mockResolvedValue([makeRow()]);
    d.gateway.fetchPaymentsForOrder.mockResolvedValue([
      { id: 'pay_c', status: 'captured' },
    ]);

    await d.service.reconcile();

    expect(d.paymentService.applyGatewayCapture).toHaveBeenCalledWith({
      razorpayOrderId: 'order_1',
      razorpayPaymentId: 'pay_c',
    });
    expect(d.payments.updateById).not.toHaveBeenCalled();
  });

  it('skips when the gateway is inconclusive (null — mock/dev)', async () => {
    const d = makeDeps();
    d.payments.findStalePendingPayments.mockResolvedValue([makeRow()]);
    d.gateway.fetchPaymentsForOrder.mockResolvedValue(null);

    await d.service.reconcile();

    expect(d.paymentService.applyGatewayCapture).not.toHaveBeenCalled();
    expect(d.payments.updateById).not.toHaveBeenCalled();
    expect(d.billingEmitter.emitPaymentAbandoned).not.toHaveBeenCalled();
  });

  it('abandons a >24h Pending row whose gateway attempts all failed (and emits the abandon event)', async () => {
    const d = makeDeps();
    d.payments.findStalePendingPayments.mockResolvedValue([
      makeRow({ createdAt: new Date(Date.now() - 25 * HOUR) }),
    ]);
    d.gateway.fetchPaymentsForOrder.mockResolvedValue([
      { id: 'pay_f', status: 'failed' },
    ]);

    await d.service.reconcile();

    expect(d.payments.updateById).toHaveBeenCalledTimes(1);
    const [id, patch] = d.payments.updateById.mock.calls[0];
    expect(id).toBe(1);
    expect((patch as { status: string }).status).toBe(
      PaymentRecordStatus.Failed,
    );
    expect(d.billingEmitter.emitPaymentAbandoned).toHaveBeenCalledTimes(1);
  });

  it('leaves a young Pending row alone even when the gateway shows no payments', async () => {
    const d = makeDeps();
    d.payments.findStalePendingPayments.mockResolvedValue([
      makeRow({ createdAt: new Date(Date.now() - 2 * HOUR) }),
    ]);
    d.gateway.fetchPaymentsForOrder.mockResolvedValue([]);

    await d.service.reconcile();

    expect(d.payments.updateById).not.toHaveBeenCalled();
    expect(d.billingEmitter.emitPaymentAbandoned).not.toHaveBeenCalled();
  });
});

describe('PaymentReconcilerService stuck-refund sweep', () => {
  it('Refunding with a gateway refund id: processed → applyGatewayRefundOutcome(processed)', async () => {
    const d = makeDeps();
    d.payments.findStuckRefunds.mockResolvedValue([
      makeRow({
        status: PaymentRecordStatus.Refunding,
        razorpayPaymentId: 'pay_1',
        acquirerData: { refundIdempotencyKey: 'k', refundGatewayId: 'rf_1' },
      }),
    ]);
    d.gateway.fetchRefund.mockResolvedValue({ id: 'rf_1', status: 'processed' });

    await d.service.reconcile();

    expect(d.paymentService.applyGatewayRefundOutcome).toHaveBeenCalledWith({
      refundId: 'rf_1',
      razorpayPaymentId: 'pay_1',
      outcome: 'processed',
    });
    expect(d.paymentService.redriveRefund).not.toHaveBeenCalled();
  });

  it('Refunding with a gateway refund id: null probe (mock/dev) skips', async () => {
    const d = makeDeps();
    d.payments.findStuckRefunds.mockResolvedValue([
      makeRow({
        status: PaymentRecordStatus.Refunding,
        razorpayPaymentId: 'pay_1',
        acquirerData: { refundGatewayId: 'rf_1' },
      }),
    ]);
    d.gateway.fetchRefund.mockResolvedValue(null);

    await d.service.reconcile();

    expect(d.paymentService.applyGatewayRefundOutcome).not.toHaveBeenCalled();
    expect(d.paymentService.redriveRefund).not.toHaveBeenCalled();
  });

  it('RefundFailed rows are re-driven through the refund phases', async () => {
    const d = makeDeps();
    d.payments.findStuckRefunds.mockResolvedValue([
      makeRow({
        id: 8,
        status: PaymentRecordStatus.RefundFailed,
        razorpayPaymentId: 'pay_8',
        acquirerData: { refundIdempotencyKey: 'k8' },
      }),
    ]);

    await d.service.reconcile();

    expect(d.paymentService.redriveRefund).toHaveBeenCalledWith(8);
    expect(d.gateway.fetchRefund).not.toHaveBeenCalled();
  });

  it('Refunding WITHOUT a recorded gateway refund id is re-driven (settle may never have run)', async () => {
    const d = makeDeps();
    d.payments.findStuckRefunds.mockResolvedValue([
      makeRow({
        id: 9,
        status: PaymentRecordStatus.Refunding,
        razorpayPaymentId: 'pay_9',
        acquirerData: { refundIdempotencyKey: 'k9' },
      }),
    ]);

    await d.service.reconcile();

    expect(d.paymentService.redriveRefund).toHaveBeenCalledWith(9);
  });

  it('overlap guard: a second reconcile during the first is a no-op', async () => {
    const d = makeDeps();
    let release: () => void = () => undefined;
    d.payments.findStalePendingPayments.mockImplementation(
      () =>
        new Promise((resolve) => {
          release = () => resolve([]);
        }),
    );

    const first = d.service.reconcile();
    const second = d.service.reconcile();
    release();
    await Promise.all([first, second]);

    expect(d.payments.findStalePendingPayments).toHaveBeenCalledTimes(1);
  });
});

describe('OrphanOrderPaymentReconcilerService sweep (hosted in order-management)', () => {
  function makeOrphanDeps() {
    const billingReads = {
      listOrphanCompletedOrderPayments: jest.fn().mockResolvedValue([]),
    };
    const billingCommands = {
      recordOrphanOrderPaymentRecoveryAttempt: jest.fn().mockResolvedValue(1),
    };
    const completeOrphan = { execute: jest.fn().mockResolvedValue('completed') };
    const emitter = { emitAsync: jest.fn().mockResolvedValue(undefined) };
    const service = new OrphanOrderPaymentReconcilerService(
      billingReads as any,
      billingCommands as any,
      completeOrphan as any,
      emitter as any,
    );
    return { billingReads, billingCommands, completeOrphan, emitter, service };
  }

  it('dispatches each stale orphan to the completion service', async () => {
    const d = makeOrphanDeps();
    d.billingReads.listOrphanCompletedOrderPayments.mockResolvedValue([
      { paymentId: 31 },
      { paymentId: 32 },
    ]);

    await d.service.reconcile();

    expect(d.completeOrphan.execute).toHaveBeenCalledWith(31);
    expect(d.completeOrphan.execute).toHaveBeenCalledWith(32);
    expect(
      d.billingCommands.recordOrphanOrderPaymentRecoveryAttempt,
    ).not.toHaveBeenCalled();
  });

  it('counts transient failures; alerts admins at 3 attempts (never auto-refunds)', async () => {
    const d = makeOrphanDeps();
    d.billingReads.listOrphanCompletedOrderPayments.mockResolvedValue([
      { paymentId: 31 },
    ]);
    d.completeOrphan.execute.mockRejectedValue(new Error('db down'));
    d.billingCommands.recordOrphanOrderPaymentRecoveryAttempt.mockResolvedValue(
      3,
    );

    await d.service.reconcile();

    expect(
      d.billingCommands.recordOrphanOrderPaymentRecoveryAttempt,
    ).toHaveBeenCalledWith(31, 'db down');
    expect(d.emitter.emitAsync).toHaveBeenCalledWith(
      DomainEvent.OUTBOX_EVENT_EXHAUSTED,
      expect.objectContaining({ outboxEventId: 31, aggregateId: '31' }),
    );
  });

  it('below the alert threshold only the attempt is recorded', async () => {
    const d = makeOrphanDeps();
    d.billingReads.listOrphanCompletedOrderPayments.mockResolvedValue([
      { paymentId: 31 },
    ]);
    d.completeOrphan.execute.mockRejectedValue(new Error('flaky'));
    d.billingCommands.recordOrphanOrderPaymentRecoveryAttempt.mockResolvedValue(
      2,
    );

    await d.service.reconcile();

    expect(d.emitter.emitAsync).not.toHaveBeenCalled();
  });
});
