import { RefreshOrderAllocationService } from '@order-management/application/services/refresh-order-allocation.service';
import { OrderAggregate } from '@order-management/domain/entities/order.aggregate';
import { OrderNotFoundError } from '@order-management/order-management.errors';
import { InventoryBalanceAggregate } from '@inventory-management/domain/entities/inventory-balance.aggregate';
import {
  OrderAllocationStatus,
  OrderFulfillmentStatus,
  OrderLifecycleStatus,
  OrderPaymentStatus,
  OrderType,
} from '@shared/enums/domain.enums';
import { DomainEvent } from '@shared/events/domain-events.enum';

function makeBackorderedOrder({
  paymentStatus = OrderPaymentStatus.FREE,
  lines,
}: {
  paymentStatus?: OrderPaymentStatus;
  lines: Array<{
    id: number;
    inventoryItemId: number;
    quantity: number;
    reservedQty: number;
    backorderedQty: number;
  }>;
}) {
  return new OrderAggregate({
    id: 42,
    referenceId: 'ORD-1',
    franchiseId: 'FR-1',
    franchiseeId: 7,
    programId: null,
    orderType: OrderType.CI_TRAINING,
    paymentStatus,
    status: OrderLifecycleStatus.ACTIVE,
    allocationStatus: OrderAllocationStatus.BACKORDERED,
    fulfillmentStatus: OrderFulfillmentStatus.BACKORDERED,
    totalAmount: 0,
    invoicePreview: null,
    createdBy: 1,
    paidAt: null,
    readyToShipAt: null,
    backorderedAt: new Date(),
    cancelledAt: null,
    lines: lines.map((l) => ({
      id: l.id,
      inventoryItemId: l.inventoryItemId,
      quantity: l.quantity,
      unitPrice: 0,
      totalPrice: 0,
      studentId: null,
      instructorId: null,
      reservedQty: l.reservedQty,
      backorderedQty: l.backorderedQty,
      fulfilledQty: 0,
    })),
  });
}

function makeBalance(onHandQty: number, inventoryItemId = 100) {
  return InventoryBalanceAggregate.create({
    inventoryItemId,
    locationId: 1,
    onHandQty,
    reservedQty: 0,
    onOrderQty: 0,
    weightedAverageCost: 0,
  });
}

function makeDeps(order: OrderAggregate | null, balancesByItemId: Map<number, InventoryBalanceAggregate>) {
  const transactions = {
    run: jest.fn(async <T,>(fn: (t: unknown) => Promise<T>) => fn({})),
  };

  const findAggregateByIdForUpdate = jest.fn(async () => order);
  const updateAggregate = jest.fn(async (agg: OrderAggregate) => agg);
  const orders = {
    findAggregateByIdForUpdate,
    updateAggregate,
  };

  const findByItemAndLocationForUpdate = jest.fn(async (itemId: number) => balancesByItemId.get(itemId) ?? null);
  const balances = { findByItemAndLocationForUpdate };

  const publish = jest.fn(async () => undefined);
  const outbox = { publish };

  // The service now resolves the franchise's warehouse location through the
  // franchise-network read facade (5th constructor dep). None of the cases
  // below take the PENDING_ALLOCATION + PAID re-drive path that uses it, but
  // the dependency still has to be supplied.
  const franchiseReads = {
    resolveWarehouseLocationIdForFranchise: jest.fn(async () => 1),
  };

  return { transactions, orders, balances, outbox, franchiseReads };
}

describe('RefreshOrderAllocationService', () => {
  it('throws OrderNotFoundError when the order does not exist', async () => {
    const { transactions, orders, balances, outbox, franchiseReads } = makeDeps(null, new Map());
    const service = new RefreshOrderAllocationService(
      transactions as any,
      balances as any,
      orders as any,
      outbox as any,
      franchiseReads as any,
    );

    await expect(service.execute(42)).rejects.toBeInstanceOf(OrderNotFoundError);
  });

  it('returns without changes when the order is not BACKORDERED', async () => {
    const order = new OrderAggregate({
      id: 42,
      referenceId: 'ORD-1',
      franchiseId: 'FR-1',
      franchiseeId: 7,
      programId: null,
      orderType: OrderType.CI_TRAINING,
      paymentStatus: OrderPaymentStatus.FREE,
      status: OrderLifecycleStatus.ACTIVE,
      allocationStatus: OrderAllocationStatus.ALLOCATED,
      fulfillmentStatus: OrderFulfillmentStatus.READY_TO_SHIP,
      totalAmount: 0,
      invoicePreview: null,
      createdBy: 1,
      paidAt: null,
      readyToShipAt: new Date(),
      backorderedAt: null,
      cancelledAt: null,
      lines: [],
    });
    const { transactions, orders, balances, outbox, franchiseReads } = makeDeps(order, new Map());
    const service = new RefreshOrderAllocationService(
      transactions as any,
      balances as any,
      orders as any,
      outbox as any,
      franchiseReads as any,
    );

    const result = await service.execute(42);

    expect(result.linesUpdated).toBe(0);
    expect(result.allocationStatus).toBe(OrderAllocationStatus.ALLOCATED);
    expect(orders.updateAggregate).not.toHaveBeenCalled();
    expect(outbox.publish).not.toHaveBeenCalled();
  });

  it('reconciles a FREE CI order whose backordered item now has on-hand stock', async () => {
    const order = makeBackorderedOrder({
      paymentStatus: OrderPaymentStatus.FREE,
      lines: [
        { id: 1, inventoryItemId: 100, quantity: 5, reservedQty: 0, backorderedQty: 5 },
      ],
    });
    const balances = new Map([[100, makeBalance(1000, 100)]]);
    const deps = makeDeps(order, balances);
    const service = new RefreshOrderAllocationService(
      deps.transactions as any,
      deps.balances as any,
      deps.orders as any,
      deps.outbox as any,
      deps.franchiseReads as any,
    );

    const result = await service.execute(42);

    expect(deps.orders.updateAggregate).toHaveBeenCalledTimes(1);
    const saved = deps.orders.updateAggregate.mock.calls[0][0] as OrderAggregate;
    const savedProps = saved.toProps();
    expect(savedProps.allocationStatus).toBe(OrderAllocationStatus.ALLOCATED);
    expect(savedProps.lines[0].reservedQty).toBe(5);
    expect(savedProps.lines[0].backorderedQty).toBe(0);
    expect(result.linesUpdated).toBe(1);
    expect(result.totalReservedDelta).toBe(5);
    expect(deps.outbox.publish).toHaveBeenCalledWith(
      expect.objectContaining({
        eventName: DomainEvent.ORDER_MANAGEMENT_ORDER_READY_TO_SHIP,
        aggregateId: 42,
      }),
    );
  });

  it('keeps order BACKORDERED when only one of two backordered items now has stock', async () => {
    const order = makeBackorderedOrder({
      lines: [
        { id: 1, inventoryItemId: 100, quantity: 5, reservedQty: 0, backorderedQty: 5 },
        { id: 2, inventoryItemId: 200, quantity: 3, reservedQty: 0, backorderedQty: 3 },
      ],
    });
    const balances = new Map([
      [100, makeBalance(1000, 100)],
      [200, makeBalance(0, 200)],
    ]);
    const deps = makeDeps(order, balances);
    const service = new RefreshOrderAllocationService(
      deps.transactions as any,
      deps.balances as any,
      deps.orders as any,
      deps.outbox as any,
      deps.franchiseReads as any,
    );

    const result = await service.execute(42);

    expect(deps.orders.updateAggregate).toHaveBeenCalledTimes(1);
    const saved = deps.orders.updateAggregate.mock.calls[0][0] as OrderAggregate;
    const savedProps = saved.toProps();
    expect(savedProps.allocationStatus).toBe(OrderAllocationStatus.BACKORDERED);
    expect(savedProps.lines[0].reservedQty).toBe(5);
    expect(savedProps.lines[0].backorderedQty).toBe(0);
    expect(savedProps.lines[1].reservedQty).toBe(0);
    expect(savedProps.lines[1].backorderedQty).toBe(3);
    expect(result.linesUpdated).toBe(1);
    expect(result.totalReservedDelta).toBe(5);
    expect(deps.outbox.publish).not.toHaveBeenCalled();
  });

  it('returns no-op when stock is still 0 for all backordered items', async () => {
    const order = makeBackorderedOrder({
      lines: [
        { id: 1, inventoryItemId: 100, quantity: 5, reservedQty: 0, backorderedQty: 5 },
      ],
    });
    const balances = new Map([[100, makeBalance(0, 100)]]);
    const deps = makeDeps(order, balances);
    const service = new RefreshOrderAllocationService(
      deps.transactions as any,
      deps.balances as any,
      deps.orders as any,
      deps.outbox as any,
      deps.franchiseReads as any,
    );

    const result = await service.execute(42);

    expect(result.linesUpdated).toBe(0);
    expect(result.totalReservedDelta).toBe(0);
    expect(deps.orders.updateAggregate).not.toHaveBeenCalled();
    expect(deps.outbox.publish).not.toHaveBeenCalled();
  });

  it('partially reconciles when on-hand is less than backordered qty', async () => {
    const order = makeBackorderedOrder({
      lines: [
        { id: 1, inventoryItemId: 100, quantity: 10, reservedQty: 0, backorderedQty: 10 },
      ],
    });
    const balances = new Map([[100, makeBalance(4, 100)]]);
    const deps = makeDeps(order, balances);
    const service = new RefreshOrderAllocationService(
      deps.transactions as any,
      deps.balances as any,
      deps.orders as any,
      deps.outbox as any,
      deps.franchiseReads as any,
    );

    const result = await service.execute(42);

    const saved = deps.orders.updateAggregate.mock.calls[0][0] as OrderAggregate;
    const savedProps = saved.toProps();
    expect(savedProps.allocationStatus).toBe(OrderAllocationStatus.BACKORDERED);
    expect(savedProps.lines[0].reservedQty).toBe(4);
    expect(savedProps.lines[0].backorderedQty).toBe(6);
    expect(result.linesUpdated).toBe(1);
    expect(result.totalReservedDelta).toBe(4);
    expect(deps.outbox.publish).not.toHaveBeenCalled();
  });
});
