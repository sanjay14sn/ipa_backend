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

  it('returns same balance and 0 delta when no on-hand stock is available', () => {
    const b = balance({ onHandQty: 0, reservedQty: 5 });
    const { balance: next, reservedDelta } = b.reserveFromAvailable(4);

    expect(next).toBe(b);
    expect(reservedDelta).toBe(0);
    expect(next.availableQty()).toBe(0);
  });

  it('returns only the partial on-hand quantity when request exceeds available', () => {
    const b = balance({ onHandQty: 2, reservedQty: 8 });
    const { balance: next, reservedDelta } = b.reserveFromAvailable(5);

    expect(reservedDelta).toBe(2);
    expect(next).toBe(b);
    expect(next.toProps().reservedQty).toBe(8);
    expect(next.availableQty()).toBe(2);
  });

  it('returns the full requested amount when on-hand covers the request without mutating reserved quantity', () => {
    const b = balance({ onHandQty: 10, reservedQty: 2 });
    const { balance: next, reservedDelta } = b.reserveFromAvailable(5);

    expect(reservedDelta).toBe(5);
    expect(next).toBe(b);
    expect(next.toProps().reservedQty).toBe(2);
    expect(next.availableQty()).toBe(10);
  });

  it('throws when units is negative', () => {
    expect(() => balance().reserveFromAvailable(-1)).toThrow(ErrorException);
  });

  it('ignores over-reservation and uses on-hand stock for delta', () => {
    const b = balance({ onHandQty: 5, reservedQty: 10 });
    const { balance: next, reservedDelta } = b.reserveFromAvailable(3);

    expect(next).toBe(b);
    expect(reservedDelta).toBe(3);
    expect(next.toProps().reservedQty).toBe(10);
  });
});
