import { ReleaseCancelledOrderService } from '@inventory-management/application/services/release-cancelled-order.service';
import { DomainEvent } from '@shared/events/domain-events.enum';

function makeDeps() {
  const txn = { id: 'txn-1' };
  const balance = {
    toProps: () => ({ onOrderQty: 5 }),
    reduceOnOrderBy: jest.fn(() => ({
      reduced: true,
      toProps: () => ({ onOrderQty: 3 }),
    })),
  };
  const balances = {
    findByItemAndLocationForUpdate: jest.fn().mockResolvedValue(balance),
    updateAggregate: jest.fn().mockResolvedValue({}),
  };
  const outbox = { publish: jest.fn().mockResolvedValue({ id: 1 }) };
  const transactions = {
    run: jest.fn(async (fn: (t: unknown) => Promise<unknown>) => fn(txn)),
  };
  const idempotency = { recordOnce: jest.fn().mockResolvedValue(true) };
  return { txn, balance, balances, outbox, transactions, idempotency };
}

function makeService(d: ReturnType<typeof makeDeps>) {
  return new ReleaseCancelledOrderService(
    d.balances as any,
    d.outbox as any,
    d.transactions as any,
    d.idempotency as any,
    { recordMovements: jest.fn().mockResolvedValue(undefined) } as any,
  );
}

const event = {
  orderId: 42,
  franchiseId: 'FR-1',
  franchiseeId: 7,
  items: [
    { orderItemId: 1, inventoryItemId: 11, orderedQty: 2 },
    { orderItemId: 2, inventoryItemId: 12, orderedQty: 1 },
  ],
  locationId: 5,
} as any;

describe('ReleaseCancelledOrderService (idempotent single transaction)', () => {
  it('records the namespaced tombstone in-transaction, releases every line, and publishes in the same transaction', async () => {
    const deps = makeDeps();
    const service = makeService(deps);

    const result: any = await service.execute(event);

    expect(deps.transactions.run).toHaveBeenCalledTimes(1);
    expect(deps.idempotency.recordOnce).toHaveBeenCalledWith(
      'order-management.order-cancelled:release-stock',
      '42',
      { transaction: deps.txn },
    );

    expect(deps.balances.findByItemAndLocationForUpdate).toHaveBeenCalledTimes(2);
    expect(deps.balance.reduceOnOrderBy).toHaveBeenCalledWith(2);
    expect(deps.balance.reduceOnOrderBy).toHaveBeenCalledWith(1);
    for (const call of deps.balances.updateAggregate.mock.calls) {
      expect(call[1]).toEqual({ transaction: deps.txn });
    }

    expect(deps.outbox.publish).toHaveBeenCalledTimes(1);
    expect(deps.outbox.publish.mock.calls[0][0]).toMatchObject({
      eventName: DomainEvent.INVENTORY_MANAGEMENT_STOCK_RELEASED,
      aggregateId: 42,
      transaction: deps.txn,
    });
    expect(result).toMatchObject({ orderId: 42 });
  });

  it('is a no-op on duplicate delivery: returns null, no balance writes, no publish', async () => {
    const deps = makeDeps();
    deps.idempotency.recordOnce.mockResolvedValue(false);
    const service = makeService(deps);

    const result = await service.execute(event);

    expect(result).toBeNull();
    expect(deps.balances.findByItemAndLocationForUpdate).not.toHaveBeenCalled();
    expect(deps.balances.updateAggregate).not.toHaveBeenCalled();
    expect(deps.outbox.publish).not.toHaveBeenCalled();
  });

  it('skips items with no balance row but still publishes', async () => {
    const deps = makeDeps();
    deps.balances.findByItemAndLocationForUpdate
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce(deps.balance);
    const service = makeService(deps);

    await service.execute(event);

    expect(deps.balances.updateAggregate).toHaveBeenCalledTimes(1);
    expect(deps.outbox.publish).toHaveBeenCalledTimes(1);
  });
});
