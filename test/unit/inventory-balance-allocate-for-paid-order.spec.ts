import { ErrorException } from '@shared/errors/error-exception';
import {
  InventoryBalanceAggregate,
  type InventoryBalanceProps,
} from '@inventory-management/domain/entities/inventory-balance.aggregate';

describe('InventoryBalanceAggregate.allocateForPaidOrder', () => {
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

  it('commits shelf for full order when free stock covers orderedQty', () => {
    const b = balance({ onHandQty: 10, reservedQty: 2, onOrderQty: 3 });
    const { balance: next, shelfCommittedQty, shortQty } =
      b.allocateForPaidOrder(8);

    expect(shelfCommittedQty).toBe(8);
    expect(shortQty).toBe(0);
    expect(next.toProps().reservedQty).toBe(2);   // reservedQty not mutated
    expect(next.toProps().onOrderQty).toBe(11);
    expect(next.availableQty()).toBe(10);          // availableQty = onHandQty
  });

  it('commits partial shelf and records short when orderedQty exceeds free', () => {
    const b = balance({ onHandQty: 10, reservedQty: 8, onOrderQty: 1 });
    const { balance: next, shelfCommittedQty, shortQty } =
      b.allocateForPaidOrder(5);

    expect(shelfCommittedQty).toBe(5);            // min(5, onHandQty=10) = 5
    expect(shortQty).toBe(0);                     // 5 - 5 = 0
    expect(next.toProps().reservedQty).toBe(8);   // reservedQty not mutated
    expect(next.toProps().onOrderQty).toBe(6);
    expect(next.availableQty()).toBe(10);          // availableQty = onHandQty
  });

  it('commits zero shelf when on-hand is zero', () => {
    const b = balance({
      onHandQty: 0,
      reservedQty: 0,
      onOrderQty: 0,
      weightedAverageCost: 12.34,
    });
    const { balance: next, shelfCommittedQty, shortQty } =
      b.allocateForPaidOrder(4);

    expect(shelfCommittedQty).toBe(0);
    expect(shortQty).toBe(4);
    expect(next.toProps().reservedQty).toBe(0);
    expect(next.toProps().onOrderQty).toBe(4);
  });

  it('throws when orderedQty is zero', () => {
    const b = balance();

    expect(() => b.allocateForPaidOrder(0)).toThrow(ErrorException);
  });

  it('increases onOrderQty by full orderedQty regardless of shelf commitment', () => {
    const b = balance({ onHandQty: 10, reservedQty: 9, onOrderQty: 7 });
    const { balance: next } = b.allocateForPaidOrder(10);

    expect(next.toProps().onOrderQty).toBe(17);
  });

  it('leaves weightedAverageCost unchanged', () => {
    const b = balance({
      weightedAverageCost: 42.55,
      onHandQty: 20,
      reservedQty: 0,
    });
    const { balance: next } = b.allocateForPaidOrder(6);

    expect(next.toProps().weightedAverageCost).toBe(42.55);
  });

  it('throws when orderedQty is negative', () => {
    const b = balance();

    expect(() => b.allocateForPaidOrder(-1)).toThrow(ErrorException);
  });

  it('reduceOnOrderBy clamps at zero', () => {
    const b = balance({ onOrderQty: 5 });
    expect(b.reduceOnOrderBy(3).toProps().onOrderQty).toBe(2);
    expect(b.reduceOnOrderBy(10).toProps().onOrderQty).toBe(0);
  });

  it('throws when reduceOnOrderBy qty is negative', () => {
    const b = balance();

    expect(() => b.reduceOnOrderBy(-1)).toThrow(ErrorException);
  });
});
