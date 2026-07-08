import { RefreshOrderAllocationService } from '@order-management/application/services/refresh-order-allocation.service';
import {
  OrderAllocationStatus,
  OrderLifecycleStatus,
  OrderPaymentStatus,
} from '@shared/enums/domain.enums';
import { DomainEvent } from '@shared/events/domain-events.enum';

function makeOrder(props: Record<string, unknown>) {
  return { toProps: () => props };
}

const baseProps = {
  id: 42,
  status: OrderLifecycleStatus.ACTIVE,
  allocationStatus: OrderAllocationStatus.PENDING_ALLOCATION,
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

function makeDeps(orderProps: Record<string, unknown>) {
  const txn = { id: 'txn-1' };
  const transactions = {
    run: jest.fn(async (fn: (t: unknown) => Promise<unknown>) => fn(txn)),
  };
  const balances = {
    findByItemAndLocationForUpdate: jest.fn(),
  };
  const orders = {
    findAggregateByIdForUpdate: jest.fn().mockResolvedValue(makeOrder(orderProps)),
    updateAggregate: jest.fn(),
  };
  const outbox = { publish: jest.fn().mockResolvedValue({ id: 1 }) };
  const franchiseReads = {
    resolveWarehouseLocationIdForFranchise: jest.fn().mockResolvedValue(5),
  };
  return { txn, transactions, balances, orders, outbox, franchiseReads };
}

function makeService(d: ReturnType<typeof makeDeps>) {
  return new RefreshOrderAllocationService(
    d.transactions as any,
    d.balances as any,
    d.orders as any,
    d.outbox as any,
    d.franchiseReads as any,
  );
}

describe('RefreshOrderAllocationService PENDING_ALLOCATION re-drive', () => {
  it('re-publishes ORDER_PAID for an ACTIVE + PAID order stuck PENDING_ALLOCATION without touching balances', async () => {
    const deps = makeDeps(baseProps);
    const service = makeService(deps);

    const result = await service.execute(42);

    // balances untouched — allocation happens on the consumer side only
    expect(deps.balances.findByItemAndLocationForUpdate).not.toHaveBeenCalled();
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
      franchiseeId: 7,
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

    expect(result).toMatchObject({
      orderId: 42,
      allocationStatus: OrderAllocationStatus.PENDING_ALLOCATION,
      linesUpdated: 0,
      totalReservedDelta: 0,
    });
    expect(result.message).toMatch(/re-queued/i);
  });

  it('does NOT re-drive a PENDING_ALLOCATION order that is not PAID', async () => {
    const deps = makeDeps({
      ...baseProps,
      paymentStatus: OrderPaymentStatus.PENDING,
    });
    const service = makeService(deps);

    const result = await service.execute(42);

    expect(deps.outbox.publish).not.toHaveBeenCalled();
    expect(result.message).toMatch(/not backordered/i);
  });

  it('does NOT re-drive an inactive order', async () => {
    const deps = makeDeps({
      ...baseProps,
      status: OrderLifecycleStatus.CANCELLED,
    });
    const service = makeService(deps);

    const result = await service.execute(42);

    expect(deps.outbox.publish).not.toHaveBeenCalled();
    expect(result.message).toBe('Order is not active');
  });
});
