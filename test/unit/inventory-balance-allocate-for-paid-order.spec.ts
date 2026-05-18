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

  it('commits shelf from on-hand stock and ignores existing reserved quantity', () => {
    const b = balance({ onHandQty: 10, reservedQty: 2, onOrderQty: 3 });
    const { balance: next, shelfCommittedQty, shortQty } =
      b.allocateForPaidOrder(6);

    expect(shelfCommittedQty).toBe(6);
    expect(shortQty).toBe(0);
    expect(next.toProps().reservedQty).toBe(2);
    expect(next.toProps().onOrderQty).toBe(9);
    expect(next.availableQty()).toBe(10);
  });

  it('uses on-hand stock for availability even when existing reserved quantity is high', () => {
    const b = balance({ onHandQty: 10, reservedQty: 8, onOrderQty: 1 });
    const { balance: next, shelfCommittedQty, shortQty } =
      b.allocateForPaidOrder(5);

    expect(shelfCommittedQty).toBe(5);
    expect(shortQty).toBe(0);
    expect(next.toProps().reservedQty).toBe(8);
    expect(next.toProps().onOrderQty).toBe(6);
    expect(next.availableQty()).toBe(10);
  });

  it('still commits shelf when all on-hand stock is already reserved', () => {
    const b = balance({ onHandQty: 10, reservedQty: 10, onOrderQty: 0 });
    const { balance: next, shelfCommittedQty, shortQty } =
      b.allocateForPaidOrder(4);

    expect(shelfCommittedQty).toBe(4);
    expect(shortQty).toBe(0);
    expect(next.toProps().reservedQty).toBe(10);
    expect(next.toProps().onOrderQty).toBe(4);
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
    expect(() => balance().allocateForPaidOrder(0)).toThrow(ErrorException);
  });

  it('throws when orderedQty is negative', () => {
    expect(() => balance().allocateForPaidOrder(-1)).toThrow(ErrorException);
  });

  it('increments onOrderQty by the ordered quantity', () => {
    const b = balance({ onHandQty: 10, reservedQty: 0, onOrderQty: 7 });
    const { balance: next } = b.allocateForPaidOrder(5);
    expect(next.toProps().onOrderQty).toBe(12);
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

  it('reduceOnOrderBy clamps at zero', () => {
    const b = balance({ onOrderQty: 5 });
    expect(b.reduceOnOrderBy(3).toProps().onOrderQty).toBe(2);
    expect(b.reduceOnOrderBy(10).toProps().onOrderQty).toBe(0);
  });

  it('throws when reduceOnOrderBy qty is negative', () => {
    expect(() => balance().reduceOnOrderBy(-1)).toThrow(ErrorException);
  });
});
