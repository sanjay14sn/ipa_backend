import { OrderAggregate } from '@order-management/domain/entities/order.aggregate';
import { MarkOrderRefundedService } from '@order-management/application/services/mark-order-refunded.service';
import {
  OrderAllocationStatus,
  OrderFulfillmentStatus,
  OrderLifecycleStatus,
  OrderPaymentStatus,
  OrderType,
} from '@shared/enums/domain.enums';
import { ErrorException } from '@shared/errors/error-exception';

function makeAggregate(paymentStatus: OrderPaymentStatus) {
  return new OrderAggregate({
    id: 50,
    referenceId: 'ORD-1',
    franchiseId: 'FR-1',
    franchiseeId: 5,
    orderType: OrderType.STUDENT_LEVEL_REQUEST,
    paymentStatus,
    status: OrderLifecycleStatus.CANCELLED,
    allocationStatus: OrderAllocationStatus.RELEASED,
    fulfillmentStatus: OrderFulfillmentStatus.CANCELLED,
    totalAmount: 100,
    createdBy: 5,
    lines: [
      {
        id: 1,
        inventoryItemId: 2,
        quantity: 1,
        unitPrice: 100,
        totalPrice: 100,
        reservedQty: 0,
        backorderedQty: 0,
        fulfilledQty: 0,
      },
    ],
  });
}

describe('OrderAggregate.markRefunded', () => {
  it('PAID → REFUNDED', () => {
    const next = makeAggregate(OrderPaymentStatus.PAID).markRefunded();
    expect(next.toProps().paymentStatus).toBe(OrderPaymentStatus.REFUNDED);
  });

  it('already REFUNDED → same instance (idempotent replay)', () => {
    const agg = makeAggregate(OrderPaymentStatus.REFUNDED);
    expect(agg.markRefunded()).toBe(agg);
  });

  it.each([
    OrderPaymentStatus.FREE,
    OrderPaymentStatus.PENDING,
    OrderPaymentStatus.FAILED,
  ])('%s → throws INVALID_STATE', (status) => {
    const agg = makeAggregate(status);
    let thrown: unknown = null;
    try {
      agg.markRefunded();
    } catch (e) {
      thrown = e;
    }
    expect(thrown).toBeInstanceOf(ErrorException);
    expect((thrown as ErrorException).code).toBe('INVALID_STATE');
  });
});

describe('MarkOrderRefundedService', () => {
  function makeDeps(aggregate: OrderAggregate | null) {
    const orders = {
      findAggregateByIdForUpdate: jest.fn().mockResolvedValue(aggregate),
      updateAggregate: jest.fn(
        async (...args: any[]) => args[0] as OrderAggregate,
      ),
    };
    const transactions = {
      run: jest.fn(async (fn: (t: unknown) => Promise<unknown>) => fn({})),
    };
    const service = new MarkOrderRefundedService(
      orders as any,
      transactions as any,
    );
    return { orders, transactions, service };
  }

  it('flips a PAID order to REFUNDED inside a for-update transaction', async () => {
    const d = makeDeps(makeAggregate(OrderPaymentStatus.PAID));

    await d.service.execute(50);

    expect(d.orders.findAggregateByIdForUpdate).toHaveBeenCalledWith(
      50,
      expect.anything(),
    );
    expect(d.orders.updateAggregate).toHaveBeenCalledTimes(1);
    const [updated, options] = d.orders.updateAggregate.mock.calls[0];
    expect((updated as OrderAggregate).toProps().paymentStatus).toBe(
      OrderPaymentStatus.REFUNDED,
    );
    expect(options).toEqual(
      expect.objectContaining({ transaction: expect.anything() }),
    );
  });

  it('already REFUNDED: no write (replay-safe)', async () => {
    const d = makeDeps(makeAggregate(OrderPaymentStatus.REFUNDED));

    await d.service.execute(50);

    expect(d.orders.updateAggregate).not.toHaveBeenCalled();
  });

  it('null orderId (orphan refund): no-op, no transaction', async () => {
    const d = makeDeps(null);

    await expect(d.service.execute(null)).resolves.toBeNull();

    expect(d.transactions.run).not.toHaveBeenCalled();
    expect(d.orders.findAggregateByIdForUpdate).not.toHaveBeenCalled();
  });

  it('missing order: warns and returns null without writing', async () => {
    const d = makeDeps(null);

    await expect(d.service.execute(50)).resolves.toBeNull();

    expect(d.orders.updateAggregate).not.toHaveBeenCalled();
  });
});
