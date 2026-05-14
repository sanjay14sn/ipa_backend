import { ErrorException } from '@shared/errors/error-exception';
import {
  InventoryBalanceAggregate,
  type InventoryBalanceProps,
} from '@inventory-management/domain/entities/inventory-balance.aggregate';

describe('InventoryBalanceAggregate.reserveFromAvailable', () => {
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

  it('returns same balance and 0 delta when units is 0', () => {
    const b = balance();
    const { balance: next, reservedDelta } = b.reserveFromAvailable(0);

    expect(next).toBe(b);
    expect(reservedDelta).toBe(0);
    expect(next.toProps().reservedQty).toBe(2);
  });

  it('returns same balance and 0 delta when no free stock available', () => {
    // available = 5 - 5 = 0
    const b = balance({ onHandQty: 5, reservedQty: 5 });
    const { balance: next, reservedDelta } = b.reserveFromAvailable(4);

    expect(next).toBe(b);
    expect(reservedDelta).toBe(0);
    expect(next.availableQty()).toBe(0);
  });

  it('reserves only the partial available quantity when request exceeds available', () => {
    // available = 10 - 8 = 2; request 5 → delta = 2
    const b = balance({ onHandQty: 10, reservedQty: 8 });
    const { balance: next, reservedDelta } = b.reserveFromAvailable(5);

    expect(reservedDelta).toBe(2);
    expect(next).not.toBe(b);
    expect(next.toProps().reservedQty).toBe(10);  // 8 + 2
    expect(next.availableQty()).toBe(0);           // 10 - 10
  });

  it('reserves the full requested amount when available covers the request', () => {
    // available = 10 - 2 = 8; request 5 → delta = 5
    const b = balance({ onHandQty: 10, reservedQty: 2 });
    const { balance: next, reservedDelta } = b.reserveFromAvailable(5);

    expect(reservedDelta).toBe(5);
    expect(next).not.toBe(b);
    expect(next.toProps().reservedQty).toBe(7);   // 2 + 5
    expect(next.availableQty()).toBe(3);           // 10 - 7
  });

  it('throws when units is negative', () => {
    expect(() => balance().reserveFromAvailable(-1)).toThrow(ErrorException);
  });

  it('returns no change when aggregate is over-reserved', () => {
    // available = max(0, 5 - 10) = 0 → delta = 0
    const b = balance({ onHandQty: 5, reservedQty: 10 });
    const { balance: next, reservedDelta } = b.reserveFromAvailable(3);

    expect(next).toBe(b);
    expect(reservedDelta).toBe(0);
    expect(next.toProps().reservedQty).toBe(10);
  });
});
