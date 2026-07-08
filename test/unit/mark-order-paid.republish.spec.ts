import { MarkOrderPaidService } from '@order-management/application/services/mark-order-paid.service';
import { OrderPaymentStatus } from '@shared/enums/domain.enums';
import { DomainEvent } from '@shared/events/domain-events.enum';

const paidProps = {
  id: 42,
  paymentStatus: OrderPaymentStatus.PAID,
  franchiseId: 'FR-1',
  franchiseeId: 7,
  lines: [
    {
      id: 1,
      inventoryItemId: 11,
      quantity: 2,
      reservedQty: 0,
      backorderedQty: 0,
    },
  ],
};

function makeDeps(order: unknown) {
  const txn = { id: 'txn-1' };
  const orders = {
    findAggregateByIdForUpdate: jest.fn().mockResolvedValue(order),
    updateAggregate: jest.fn(),
    setAllocationLocation: jest.fn().mockResolvedValue(undefined),
  };
  const outbox = { publish: jest.fn().mockResolvedValue({ id: 1 }) };
  const orderQueries = {
    assertAdminCanAccessOrder: jest.fn().mockResolvedValue(undefined),
  };
  const transactions = {
    run: jest.fn(async (fn: (t: unknown) => Promise<unknown>) => fn(txn)),
  };
  const franchiseReads = {
    resolveWarehouseLocationIdForFranchise: jest.fn().mockResolvedValue(5),
  };
  return { txn, orders, outbox, orderQueries, transactions, franchiseReads };
}

function makeService(d: ReturnType<typeof makeDeps>) {
  return new MarkOrderPaidService(
    d.orders as any,
    d.outbox as any,
    d.orderQueries as any,
    d.transactions as any,
    d.franchiseReads as any,
  );
}

describe('MarkOrderPaidService re-publish on already-PAID', () => {
  it('re-publishes ORDER_PAID built from the current aggregate without mutating the order', async () => {
    const markPaid = jest.fn();
    const deps = makeDeps({ toProps: () => paidProps, markPaid });
    const service = makeService(deps);

    await service.execute(42);

    expect(markPaid).not.toHaveBeenCalled();
    expect(deps.orders.updateAggregate).not.toHaveBeenCalled();

    expect(deps.outbox.publish).toHaveBeenCalledTimes(1);
    const publishArg = deps.outbox.publish.mock.calls[0][0];
    expect(publishArg).toMatchObject({
      eventName: DomainEvent.ORDER_MANAGEMENT_ORDER_PAID,
      aggregateName: 'order',
      aggregateId: 42,
    });
    expect(publishArg.payload).toMatchObject({
      orderId: 42,
      franchiseId: 'FR-1',
      locationId: 5,
      items: [
        {
          orderItemId: 1,
          inventoryItemId: 11,
          orderedQty: 2,
          reservedQty: 0,
          backorderedQty: 0,
        },
      ],
    });
    // F29: the resolved allocation location is persisted in the same txn.
    expect(deps.orders.setAllocationLocation).toHaveBeenCalledWith(
      42,
      5,
      deps.txn,
    );
  });

  it('still publishes nothing for a FREE order', async () => {
    const deps = makeDeps({
      toProps: () => ({ ...paidProps, paymentStatus: OrderPaymentStatus.FREE }),
      markPaid: jest.fn(),
    });
    const service = makeService(deps);

    await service.execute(42);

    expect(deps.outbox.publish).not.toHaveBeenCalled();
    expect(deps.orders.updateAggregate).not.toHaveBeenCalled();
  });

  it('marks a PENDING order paid and publishes the event built from the saved aggregate', async () => {
    const savedProps = { ...paidProps };
    const saved = { toProps: () => savedProps };
    const order = {
      toProps: () => ({
        ...paidProps,
        paymentStatus: OrderPaymentStatus.PENDING,
      }),
      markPaid: jest.fn(() => ({ marked: true })),
    };
    const deps = makeDeps(order);
    deps.orders.updateAggregate.mockResolvedValue(saved);
    const service = makeService(deps);

    await service.execute(42);

    expect(order.markPaid).toHaveBeenCalledTimes(1);
    expect(deps.orders.updateAggregate).toHaveBeenCalledWith(
      { marked: true },
      { transaction: deps.txn },
    );
    expect(deps.outbox.publish).toHaveBeenCalledTimes(1);
    expect(deps.outbox.publish.mock.calls[0][0].payload).toMatchObject({
      orderId: 42,
      locationId: 5,
    });
    // F29: persisted for the newly-paid branch too, in the same txn.
    expect(deps.orders.setAllocationLocation).toHaveBeenCalledWith(
      42,
      5,
      deps.txn,
    );
  });
});
