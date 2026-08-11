import { DeliverShipmentService } from '@fulfillment/application/services/deliver-shipment.service';

function makeDeps(over: {
  allocationLocationId?: number | null;
  balance?: unknown;
  order?: unknown;
} = {}) {
  const txn = { id: 'txn-1' };
  const shipments = {
    findAggregateByIdForUpdate: jest.fn().mockResolvedValue({
      toProps: () => ({ id: 9, orderId: 77 }),
      deliver: jest.fn(() => ({ delivered: true })),
    }),
    updateAggregate: jest.fn().mockResolvedValue(undefined),
    findAggregateById: jest.fn().mockResolvedValue({ id: 9 }),
  };
  const fulfilled = { fulfilled: true, toProps: () => ({ onHandQty: 7 }) };
  const balance =
    'balance' in over
      ? over.balance
      : {
          toProps: () => ({ onHandQty: 10 }),
          fulfill: jest.fn(() => fulfilled),
        };
  const balances = {
    findByItemAndLocationForUpdate: jest.fn().mockResolvedValue(balance),
    updateAggregate: jest.fn().mockResolvedValue(undefined),
  };
  const reservations = { releaseByOrderId: jest.fn().mockResolvedValue(0) };
  const order =
    'order' in over
      ? over.order
      : {
          toProps: () => ({
            id: 77,
            allocationLocationId: over.allocationLocationId ?? null,
          }),
        };
  const orders = {
    findAggregateById: jest.fn().mockResolvedValue(order),
    markFulfillmentDelivered: jest.fn().mockResolvedValue(undefined),
  };
  const orderLines = {
    findByOrderId: jest.fn().mockResolvedValue([
      { id: 1, inventoryItemId: 5, reservedQty: 3, fulfilledQty: 0 },
    ]),
    deliverLine: jest.fn().mockResolvedValue(undefined),
  };
  const transactions = {
    run: jest.fn(async (fn: (t: unknown) => Promise<unknown>) => fn(txn)),
  };
  return {
    txn,
    shipments,
    balances,
    reservations,
    orders,
    orderLines,
    transactions,
  };
}

function makeService(d: ReturnType<typeof makeDeps>) {
  return new DeliverShipmentService(
    d.shipments as any,
    d.balances as any,
    d.reservations as any,
    d.orders as any,
    d.orderLines as any,
    d.transactions as any,
    { recordMovements: jest.fn().mockResolvedValue(undefined) } as any,
  );
}

describe('DeliverShipmentService allocation location (F29)', () => {
  it('decrements stock at the order\'s persisted allocationLocationId', async () => {
    const deps = makeDeps({ allocationLocationId: 4 });
    const service = makeService(deps);

    await service.execute(9);

    expect(deps.orders.findAggregateById).toHaveBeenCalledWith(77, {
      transaction: deps.txn,
    });
    expect(deps.balances.findByItemAndLocationForUpdate).toHaveBeenCalledWith(
      5,
      4,
      deps.txn,
    );
    expect(deps.balances.updateAggregate).toHaveBeenCalledTimes(1);
  });

  it('falls back to location 1 for legacy rows with a null column', async () => {
    const deps = makeDeps({ allocationLocationId: null });
    const service = makeService(deps);

    await service.execute(9);

    expect(deps.balances.findByItemAndLocationForUpdate).toHaveBeenCalledWith(
      5,
      1,
      deps.txn,
    );
  });

  it('THROWS on a missing balance row instead of silently skipping the decrement', async () => {
    const deps = makeDeps({ allocationLocationId: 4, balance: null });
    const service = makeService(deps);

    await expect(service.execute(9)).rejects.toMatchObject({
      code: 'INVALID_STATE',
      message: expect.stringContaining('item 5'),
    });
    expect(deps.balances.updateAggregate).not.toHaveBeenCalled();
    // the throw happens inside transactions.run — the delivery rolls back
    expect(deps.transactions.run).toHaveBeenCalledTimes(1);
  });
});
