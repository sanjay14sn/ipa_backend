import { ErrorException } from '@shared/errors/error-exception';
import {
  InventoryBalanceAggregate,
  type InventoryBalanceProps,
} from '@inventory-management/domain/entities/inventory-balance.aggregate';

describe('InventoryBalanceAggregate.reserveFromAvailable', () => {
  function balance(
    overrides: Partial<Omit<InventoryBalanceProps, 'id'>> = {},
  ) {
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

  it('returns same balance and 0 delta when no stock is available', () => {
    const b = balance({ onHandQty: 5, reservedQty: 5 });
    const { balance: next, reservedDelta } = b.reserveFromAvailable(4);

    expect(next).toBe(b);                         // always returns `this`
    expect(reservedDelta).toBe(4);                // min(4, onHandQty=5) = 4
    expect(next.availableQty()).toBe(5);           // availableQty = onHandQty
  });

  it('reserves only the partial available quantity when request exceeds available', () => {
    const b = balance({ onHandQty: 10, reservedQty: 8 });
    const { balance: next, reservedDelta } = b.reserveFromAvailable(5);

    expect(reservedDelta).toBe(5);                // min(5, onHandQty=10) = 5
    expect(next.toProps().reservedQty).toBe(8);   // `this` returned — reservedQty unchanged
    expect(next.availableQty()).toBe(10);          // availableQty = onHandQty
  });

  it('reserves the full requested amount when available covers the request', () => {
    const b = balance({ onHandQty: 10, reservedQty: 2 });
    const { balance: next, reservedDelta } = b.reserveFromAvailable(5);

    expect(reservedDelta).toBe(5);
    expect(next.toProps().reservedQty).toBe(2);   // `this` returned — reservedQty unchanged
    expect(next.availableQty()).toBe(10);          // availableQty = onHandQty
  });

  it('throws when units is negative', () => {
    const b = balance();

    expect(() => b.reserveFromAvailable(-1)).toThrow(ErrorException);
  });

  it('returns no change when aggregate is over-reserved (negative availableQty)', () => {
    const b = balance({ onHandQty: 5, reservedQty: 10 });
    const { balance: next, reservedDelta } = b.reserveFromAvailable(3);

    expect(next).toBe(b);                         // always returns `this`
    expect(reservedDelta).toBe(3);                // min(3, onHandQty=5) = 3
    expect(next.toProps().reservedQty).toBe(10);  // unchanged
  });
});
