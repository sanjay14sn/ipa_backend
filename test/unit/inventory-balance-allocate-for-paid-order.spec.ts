import { ErrorException } from '@shared/errors/error-exception';
import {
  InventoryBalanceAggregate,
  type InventoryBalanceProps,
} from '@inventory-management/domain/entities/inventory-balance.aggregate';

describe('InventoryBalanceAggregate.allocateForPaidOrder', () => {
  function balance(overrides: Partial<Omit<InventoryBalanceProps, 'id'>> = {}) {
    return InventoryBalanceAggregate.create({
      inventoryItemId: 1,
      locationId: 1,
      onHandQty: 10,
      reservedQty: 2,
      onOrderQty: 0,
      weightedAverageCost: 5,
      ...overrides,
    });
  }

  it('commits shelf for full order when free stock covers orderedQty', () => {
    // available = 10 - 2 = 8; order 6 → fully committed
    const b = balance({ onHandQty: 10, reservedQty: 2, onOrderQty: 3 });
    const { balance: next, shelfCommittedQty, shortQty } = b.allocateForPaidOrder(6);

    expect(shelfCommittedQty).toBe(6);
    expect(shortQty).toBe(0);
    expect(next.toProps().reservedQty).toBe(8);   // 2 + 6
    expect(next.toProps().onOrderQty).toBe(3);    // unchanged — not a PO
    expect(next.availableQty()).toBe(2);           // 10 - 8
  });

  it('commits partial shelf and records short when orderedQty exceeds available', () => {
    // available = 10 - 8 = 2; order 5 → 2 committed, 3 backordered
    const b = balance({ onHandQty: 10, reservedQty: 8, onOrderQty: 1 });
    const { balance: next, shelfCommittedQty, shortQty } = b.allocateForPaidOrder(5);

    expect(shelfCommittedQty).toBe(2);
    expect(shortQty).toBe(3);
    expect(next.toProps().reservedQty).toBe(10);  // 8 + 2
    expect(next.toProps().onOrderQty).toBe(1);    // unchanged
    expect(next.availableQty()).toBe(0);           // 10 - 10
  });

  it('commits zero shelf when no free stock (fully reserved)', () => {
    // available = 10 - 10 = 0; all backordered
    const b = balance({ onHandQty: 10, reservedQty: 10, onOrderQty: 0 });
    const { balance: next, shelfCommittedQty, shortQty } = b.allocateForPaidOrder(4);

    expect(shelfCommittedQty).toBe(0);
    expect(shortQty).toBe(4);
    expect(next.toProps().reservedQty).toBe(10);  // unchanged
    expect(next.toProps().onOrderQty).toBe(0);    // unchanged
  });

  it('commits zero shelf when on-hand is zero', () => {
    const b = balance({ onHandQty: 0, reservedQty: 0, onOrderQty: 0, weightedAverageCost: 12.34 });
    const { balance: next, shelfCommittedQty, shortQty } = b.allocateForPaidOrder(4);

    expect(shelfCommittedQty).toBe(0);
    expect(shortQty).toBe(4);
    expect(next.toProps().reservedQty).toBe(0);
    expect(next.toProps().onOrderQty).toBe(0);
  });

  it('throws when orderedQty is zero', () => {
    expect(() => balance().allocateForPaidOrder(0)).toThrow(ErrorException);
  });

  it('throws when orderedQty is negative', () => {
    expect(() => balance().allocateForPaidOrder(-1)).toThrow(ErrorException);
  });

  it('does NOT change onOrderQty (that is for purchase orders only)', () => {
    const b = balance({ onHandQty: 10, reservedQty: 0, onOrderQty: 7 });
    const { balance: next } = b.allocateForPaidOrder(5);
    expect(next.toProps().onOrderQty).toBe(7);    // unchanged
  });

  it('leaves weightedAverageCost unchanged', () => {
    const b = balance({ weightedAverageCost: 42.55, onHandQty: 20, reservedQty: 0 });
    const { balance: next } = b.allocateForPaidOrder(6);
    expect(next.toProps().weightedAverageCost).toBe(42.55);
  });

  it('reduceOnOrderBy clamps at zero', () => {
    const b = balance({ onOrderQty: 5 });
    expect(b.reduceOnOrderBy(3).toProps().onOrderQty).toBe(2);
    expect(b.reduceOnOrderBy(10).toProps().onOrderQty).toBe(0);
  });

  it('throws when reduceOnOrderBy qty is negative', () => {
    expect(() => balance().reduceOnOrderBy(-1)).toThrow(ErrorException);
  });
});
