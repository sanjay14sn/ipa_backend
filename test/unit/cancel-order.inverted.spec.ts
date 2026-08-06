import { CancelOrderService } from '@order-management/application/services/cancel-order.service';
import { OrderAggregate } from '@order-management/domain/entities/order.aggregate';
import {
  OrderAllocationStatus,
  OrderFulfillmentStatus,
  OrderLifecycleStatus,
  OrderPaymentStatus,
  OrderType,
} from '@shared/enums/domain.enums';
import { DomainEvent } from '@shared/events/domain-events.enum';

const FAKE_T = { fake: 'txn' };

function makeAggregate(
  overrides: Partial<{
    paymentStatus: OrderPaymentStatus;
    status: OrderLifecycleStatus;
  }> = {},
) {
  return new OrderAggregate({
    id: 42,
    referenceId: 'ORD-42',
    franchiseId: 'FR-1',
    franchiseeId: 5,
    orderType: OrderType.STUDENT_LEVEL_REQUEST,
    paymentStatus: overrides.paymentStatus ?? OrderPaymentStatus.PAID,
    status: overrides.status ?? OrderLifecycleStatus.ACTIVE,
    allocationStatus: OrderAllocationStatus.ALLOCATED,
    fulfillmentStatus: OrderFulfillmentStatus.READY_TO_SHIP,
    totalAmount: 100,
    createdBy: 5,
    lines: [
      {
        id: 7,
        inventoryItemId: 2,
        quantity: 3,
        unitPrice: 10,
        totalPrice: 30,
        reservedQty: 3,
        backorderedQty: 0,
        fulfilledQty: 0,
      },
    ],
  });
}

function makeDeps(aggregate: OrderAggregate | null) {
  const calls: string[] = [];
  const orders = {
    findAggregateByIdForUpdate: jest.fn().mockResolvedValue(aggregate),
    updateAggregate: jest.fn(async (...args: any[]) => {
      calls.push('updateAggregate');
      return args[0] as OrderAggregate;
    }),
    findAggregateById: jest.fn().mockResolvedValue(aggregate),
  };
  const outbox = {
    publish: jest.fn(async (..._args: any[]) => {
      calls.push('publish');
      return {} as any;
    }),
  };
  const orderQueries = {
    assertAdminCanAccessOrder: jest.fn().mockResolvedValue(undefined),
  };
  const shipments = { findByOrderId: jest.fn().mockResolvedValue(null) };
  const payments = {
    beginRefund: jest.fn(async (..._args: any[]) => {
      calls.push('beginRefund');
      return {
        kind: 'proceed' as const,
        paymentId: 9,
        idempotencyKey: 'key-9',
        razorpayPaymentId: 'pay_9',
        amountPaise: 10000,
        orderId: 42,
      };
    }),
    settleRefund: jest.fn(
      async (
        ..._args: any[]
      ): Promise<{
        outcome: 'refunded' | 'pending' | 'failed';
        error?: unknown;
      }> => {
        calls.push('settleRefund');
        return { outcome: 'refunded' };
      },
    ),
  };
  const franchiseReads = {
    resolveWarehouseLocationIdForFranchise: jest.fn().mockResolvedValue(3),
  };
  let txnOpen = false;
  const transactions = {
    run: jest.fn(async (fn: (t: unknown) => Promise<unknown>) => {
      txnOpen = true;
      calls.push('txn:start');
      try {
        return await fn(FAKE_T);
      } finally {
        txnOpen = false;
        calls.push('txn:end');
      }
    }),
  };
  const service = new CancelOrderService(
    orders as any,
    outbox as any,
    orderQueries as any,
    shipments as any,
    payments as any,
    franchiseReads as any,
    transactions as any,
  );
  return {
    calls,
    orders,
    outbox,
    orderQueries,
    shipments,
    payments,
    franchiseReads,
    transactions,
    service,
    isTxnOpen: () => txnOpen,
  };
}

describe('CancelOrderService inverted ordering (F2)', () => {
  it('one transaction contains markCancelled + beginRefund + ORDER_CANCELLED publish; settle runs after commit', async () => {
    const d = makeDeps(makeAggregate());

    await d.service.execute(42, 77, undefined, { refund: true });

    // Everything transactional happened between txn:start and txn:end,
    // and the gateway settle strictly after.
    expect(d.calls).toEqual([
      'txn:start',
      'updateAggregate',
      'beginRefund',
      'publish',
      'txn:end',
      'settleRefund',
    ]);

    const [cancelledAgg, updateOptions] = d.orders.updateAggregate.mock.calls[0];
    expect((cancelledAgg as OrderAggregate).toProps().status).toBe(
      OrderLifecycleStatus.CANCELLED,
    );
    expect(updateOptions).toEqual({ transaction: FAKE_T });

    expect(d.payments.beginRefund).toHaveBeenCalledWith(
      expect.objectContaining({
        orderId: 42,
        franchiseeId: 5,
        reason: 'admin_cancelled_order',
        // A PAID order with no payment row (admin-marked-paid) must still be
        // cancellable — requiring one rolled the whole cancellation back.
        requirePayment: false,
        transaction: FAKE_T,
      }),
    );

    const publishArg = d.outbox.publish.mock.calls[0][0];
    expect(publishArg).toMatchObject({
      eventName: DomainEvent.ORDER_MANAGEMENT_ORDER_CANCELLED,
      aggregateId: 42,
      transaction: FAKE_T,
    });

    expect(d.payments.settleRefund).toHaveBeenCalledWith(
      expect.objectContaining({
        paymentId: 9,
        idempotencyKey: 'key-9',
        razorpayPaymentId: 'pay_9',
        amountPaise: 10000,
      }),
    );
  });

  it('refund:false cancels without touching payments', async () => {
    const d = makeDeps(makeAggregate());

    await d.service.execute(42, 77, undefined, { refund: false });

    expect(d.payments.beginRefund).not.toHaveBeenCalled();
    expect(d.payments.settleRefund).not.toHaveBeenCalled();
    expect(d.outbox.publish).toHaveBeenCalledTimes(1);
  });

  it('refund omitted defaults to refunding a PAID order (money-safe fulfillment default)', async () => {
    const d = makeDeps(makeAggregate());

    await d.service.execute(42, 77, undefined, {});

    expect(d.payments.beginRefund).toHaveBeenCalledTimes(1);
  });

  it('refund omitted on a non-PAID order skips the refund', async () => {
    const d = makeDeps(
      makeAggregate({ paymentStatus: OrderPaymentStatus.FREE }),
    );

    await d.service.execute(42, 77, undefined, {});

    expect(d.payments.beginRefund).not.toHaveBeenCalled();
  });

  it('locationId read failure aborts before any write escapes', async () => {
    const d = makeDeps(makeAggregate());
    d.franchiseReads.resolveWarehouseLocationIdForFranchise.mockRejectedValue(
      new Error('franchise lookup down'),
    );

    await expect(
      d.service.execute(42, 77, undefined, { refund: true }),
    ).rejects.toThrow('franchise lookup down');

    expect(d.orders.updateAggregate).not.toHaveBeenCalled();
    expect(d.payments.beginRefund).not.toHaveBeenCalled();
    expect(d.outbox.publish).not.toHaveBeenCalled();
    expect(d.payments.settleRefund).not.toHaveBeenCalled();
  });

  it('already-cancelled orders CONFLICT before any write', async () => {
    const d = makeDeps(
      makeAggregate({ status: OrderLifecycleStatus.CANCELLED }),
    );

    await expect(
      d.service.execute(42, 77, undefined, { refund: true }),
    ).rejects.toThrow('Order has already been cancelled');

    expect(d.orders.updateAggregate).not.toHaveBeenCalled();
    expect(d.outbox.publish).not.toHaveBeenCalled();
  });

  it('a settle failure does not fail the committed cancel', async () => {
    const d = makeDeps(makeAggregate());
    d.payments.settleRefund.mockResolvedValue({
      outcome: 'failed',
      error: new Error('rz down'),
    });

    await expect(
      d.service.execute(42, 77, undefined, { refund: true }),
    ).resolves.toBeDefined();
  });

  it('executeForFranchisee enforces ownership against the locked row', async () => {
    const d = makeDeps(makeAggregate());

    await expect(
      d.service.executeForFranchisee(42, 999, 'FR-1'),
    ).rejects.toThrow('Order belongs to another franchise');

    expect(d.orders.updateAggregate).not.toHaveBeenCalled();

    await d.service.executeForFranchisee(42, 5, 'FR-1');
    expect(d.payments.beginRefund).toHaveBeenCalledWith(
      expect.objectContaining({
        franchiseeId: 5,
        reason: 'franchisee_cancelled_order',
        // A PAID order with no payment row (admin-marked-paid) must still be
        // cancellable — requiring one rolled the whole cancellation back.
        requirePayment: false,
      }),
    );
  });
});
