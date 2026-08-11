import { AllocatePaidOrderService } from '@inventory-management/application/services/allocate-paid-order.service';
import { DomainEvent } from '@shared/events/domain-events.enum';

function makeBalance(shelfCommittedQty: number, shortQty: number) {
  return {
    allocateForPaidOrder: jest.fn(() => ({
      balance: { updated: true },
      shelfCommittedQty,
      shortQty,
    })),
  };
}

function makeDeps() {
  const txn = { id: 'txn-1' };
  const balances = {
    findByItemAndLocationForUpdate: jest.fn(),
    createAggregate: jest.fn(),
    updateAggregate: jest.fn().mockResolvedValue({}),
  };
  const outbox = { publish: jest.fn().mockResolvedValue({ id: 1 }) };
  const transactions = {
    run: jest.fn(async (fn: (t: unknown) => Promise<unknown>) => fn(txn)),
  };
  const idempotency = { recordOnce: jest.fn().mockResolvedValue(true) };
  return { txn, balances, outbox, transactions, idempotency };
}

function makeService(d: ReturnType<typeof makeDeps>) {
  return new AllocatePaidOrderService(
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
    {
      orderItemId: 1,
      inventoryItemId: 11,
      orderedQty: 2,
      reservedQty: 0,
      backorderedQty: 0,
    },
    {
      orderItemId: 2,
      inventoryItemId: 12,
      orderedQty: 3,
      reservedQty: 0,
      backorderedQty: 0,
    },
  ],
  locationId: 5,
} as any;

describe('AllocatePaidOrderService (single transaction)', () => {
  it('allocates all lines inside ONE transactions.run and publishes in the same transaction', async () => {
    const deps = makeDeps();
    deps.balances.findByItemAndLocationForUpdate
      .mockResolvedValueOnce(makeBalance(2, 0))
      .mockResolvedValueOnce(makeBalance(3, 0));
    const service = makeService(deps);

    const result: any = await service.execute(event);

    expect(deps.transactions.run).toHaveBeenCalledTimes(1);

    // tombstone recorded first, in the same transaction
    expect(deps.idempotency.recordOnce).toHaveBeenCalledTimes(1);
    expect(deps.idempotency.recordOnce).toHaveBeenCalledWith(
      DomainEvent.ORDER_MANAGEMENT_ORDER_PAID,
      '42',
      { transaction: deps.txn },
    );

    // both lines locked + written with the same transaction
    expect(deps.balances.findByItemAndLocationForUpdate).toHaveBeenCalledTimes(2);
    expect(deps.balances.findByItemAndLocationForUpdate).toHaveBeenNthCalledWith(
      1,
      11,
      5,
      deps.txn,
    );
    expect(deps.balances.updateAggregate).toHaveBeenCalledTimes(2);
    for (const call of deps.balances.updateAggregate.mock.calls) {
      expect(call[1]).toEqual({ transaction: deps.txn });
    }

    // outcome event rides the same transaction (afterCommit dispatch)
    expect(deps.outbox.publish).toHaveBeenCalledTimes(1);
    expect(deps.outbox.publish.mock.calls[0][0]).toMatchObject({
      eventName: DomainEvent.INVENTORY_MANAGEMENT_ORDER_ALLOCATED,
      aggregateId: 42,
      transaction: deps.txn,
    });

    expect(result).toMatchObject({ orderId: 42 });
    expect(result.items ?? result.lines).toBeDefined();
  });

  it('publishes BACKORDERED (still in-transaction) when any line is short', async () => {
    const deps = makeDeps();
    deps.balances.findByItemAndLocationForUpdate
      .mockResolvedValueOnce(makeBalance(2, 0))
      .mockResolvedValueOnce(makeBalance(1, 2));
    const service = makeService(deps);

    await service.execute(event);

    expect(deps.outbox.publish.mock.calls[0][0]).toMatchObject({
      eventName: DomainEvent.INVENTORY_MANAGEMENT_ORDER_BACKORDERED,
      transaction: deps.txn,
    });
  });

  it('is a no-op on duplicate delivery: returns null, touches no balances, publishes nothing', async () => {
    const deps = makeDeps();
    deps.idempotency.recordOnce.mockResolvedValue(false);
    const service = makeService(deps);

    const result = await service.execute(event);

    expect(result).toBeNull();
    expect(deps.balances.findByItemAndLocationForUpdate).not.toHaveBeenCalled();
    expect(deps.balances.createAggregate).not.toHaveBeenCalled();
    expect(deps.balances.updateAggregate).not.toHaveBeenCalled();
    expect(deps.outbox.publish).not.toHaveBeenCalled();
  });
});
