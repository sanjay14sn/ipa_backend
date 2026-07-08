import { CompleteOrphanOrderPaymentService } from '@order-management/application/services/complete-orphan-order-payment.service';
import { CreateOrderDto } from '@order-management/application/dto/create-order.dto';
import { ErrorException } from '@shared/errors/error-exception';

function makePayment(overrides: Record<string, unknown> = {}) {
  return {
    id: 9,
    status: 'Completed',
    orderId: null,
    type: 'ORDER_PAYMENT',
    franchiseId: 'FR-1',
    franchiseeId: 5,
    amount: 100,
    acquirerData: {
      studentIds: [1, 2],
      instructorIds: [],
      notes: 'leave at gate',
    },
    ...overrides,
  };
}

function makeDeps(payment: unknown) {
  const billingReads = {
    getOrderPaymentForRecovery: jest.fn().mockResolvedValue(payment),
  };
  const billingCommands = {
    refundOrphanOrderPayment: jest
      .fn()
      .mockResolvedValue({ refunded: true, paymentId: 9 }),
  };
  const createOrder = {
    executeUnified: jest.fn().mockResolvedValue({ id: 100 }),
  };
  const service = new CompleteOrphanOrderPaymentService(
    billingReads as any,
    billingCommands as any,
    createOrder as any,
  );
  return { billingReads, billingCommands, createOrder, service };
}

describe('CompleteOrphanOrderPaymentService (F1 server-driven completion)', () => {
  it('maps acquirerData to a validated CreateOrderDto and runs executeUnified with the payment claim', async () => {
    const d = makeDeps(makePayment());

    await expect(d.service.execute(9)).resolves.toBe('completed');

    expect(d.createOrder.executeUnified).toHaveBeenCalledTimes(1);
    const [dto, franchiseId, franchiseeId] =
      d.createOrder.executeUnified.mock.calls[0];
    expect(dto).toBeInstanceOf(CreateOrderDto);
    expect(dto).toMatchObject({
      studentIds: [1, 2],
      notes: 'leave at gate',
      paymentRecordId: 9,
    });
    expect(franchiseId).toBe('FR-1');
    expect(franchiseeId).toBe(5);
    expect(d.billingCommands.refundOrphanOrderPayment).not.toHaveBeenCalled();
  });

  it('deterministic rejection refunds the orphan with the rejection recorded', async () => {
    const d = makeDeps(makePayment());
    d.createOrder.executeUnified.mockRejectedValue(
      new ErrorException('STUDENT_NOT_FOUND'),
    );

    await expect(d.service.execute(9)).resolves.toBe('refunded');

    expect(d.billingCommands.refundOrphanOrderPayment).toHaveBeenCalledWith({
      paymentId: 9,
      reason: expect.stringContaining('order_rejected_STUDENT_NOT_FOUND'),
    });
  });

  it('CONFLICT (payment claim already used) means already-linked — no refund', async () => {
    const d = makeDeps(makePayment());
    d.createOrder.executeUnified.mockRejectedValue(
      new ErrorException('CONFLICT', 'Payment record has already been used'),
    );

    await expect(d.service.execute(9)).resolves.toBe('already-linked');
    expect(d.billingCommands.refundOrphanOrderPayment).not.toHaveBeenCalled();
  });

  it('transient failures rethrow so the relay/reconciler retries — never a refund', async () => {
    const d = makeDeps(makePayment());
    d.createOrder.executeUnified.mockRejectedValue(new Error('db down'));

    await expect(d.service.execute(9)).rejects.toThrow('db down');
    expect(d.billingCommands.refundOrphanOrderPayment).not.toHaveBeenCalled();
  });

  it('an unvalidatable stored cart is a deterministic rejection → refund', async () => {
    const d = makeDeps(
      makePayment({ acquirerData: { studentIds: 'not-an-array' } }),
    );

    await expect(d.service.execute(9)).resolves.toBe('refunded');
    expect(d.createOrder.executeUnified).not.toHaveBeenCalled();
    expect(d.billingCommands.refundOrphanOrderPayment).toHaveBeenCalledWith({
      paymentId: 9,
      reason: expect.stringContaining('invalid_cart'),
    });
  });

  it.each([
    ['row missing', null],
    ['not Completed', makePayment({ status: 'Pending' })],
    ['already linked to an order', makePayment({ orderId: 77 })],
    ['not an order payment', makePayment({ type: 'FRANCHISE_FEE' })],
    ['no franchise scope', makePayment({ franchiseId: null })],
    ['no franchisee', makePayment({ franchiseeId: null })],
  ])('skip guard: %s → skipped, nothing dispatched', async (_label, payment) => {
    const d = makeDeps(payment);

    await expect(d.service.execute(9)).resolves.toBe('skipped');
    expect(d.createOrder.executeUnified).not.toHaveBeenCalled();
    expect(d.billingCommands.refundOrphanOrderPayment).not.toHaveBeenCalled();
  });
});
