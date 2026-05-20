import { ErrorException } from '@shared/errors/error-exception';
import {
  InventoryBalanceAggregate,
  type InventoryBalanceProps,
} from '@inventory-management/domain/entities/inventory-balance.aggregate';

describe('InventoryBalanceAggregate.adjust', () => {
  function balance(overrides: Partial<Omit<InventoryBalanceProps, 'id'>> = {}) {
    return InventoryBalanceAggregate.create({
      inventoryItemId: 1,
      locationId: 1,
      onHandQty: 10,
      reservedQty: 0,
      onOrderQty: 0,
      weightedAverageCost: 5,
      ...overrides,
    });
  }

  describe('positive adjustment', () => {
    it('adds quantity without changing WAC when unitCost is omitted', () => {
      const b = balance({ onHandQty: 10, weightedAverageCost: 5 });
      const next = b.adjust(7);
      expect(next.toProps().onHandQty).toBe(17);
      expect(next.toProps().weightedAverageCost).toBe(5);
    });

    it('blends WAC when unitCost is supplied (same math as receive)', () => {
      // 10 @ 5 = 50; +5 @ 11 = 55; total 105 / 15 = 7
      const b = balance({ onHandQty: 10, weightedAverageCost: 5 });
      const next = b.adjust(5, 11);
      expect(next.toProps().onHandQty).toBe(15);
      expect(next.toProps().weightedAverageCost).toBe(7);
    });

    it('handles unitCost of 0 (treat as free goods) without breaking WAC math', () => {
      // 10 @ 5 = 50; +10 @ 0 = 0; total 50 / 20 = 2.5
      const b = balance({ onHandQty: 10, weightedAverageCost: 5 });
      const next = b.adjust(10, 0);
      expect(next.toProps().onHandQty).toBe(20);
      expect(next.toProps().weightedAverageCost).toBe(2.5);
    });

    it('does not touch onOrderQty or reservedQty', () => {
      const b = balance({
        onHandQty: 10,
        reservedQty: 4,
        onOrderQty: 6,
        weightedAverageCost: 3,
      });
      const next = b.adjust(5, 9).toProps();
      expect(next.reservedQty).toBe(4);
      expect(next.onOrderQty).toBe(6);
    });

    it('throws when unitCost is negative', () => {
      const b = balance();
      expect(() => b.adjust(5, -1)).toThrow(ErrorException);
    });
  });

  describe('negative adjustment', () => {
    it('reduces onHandQty without changing WAC', () => {
      const b = balance({ onHandQty: 10, weightedAverageCost: 5 });
      const next = b.adjust(-3);
      expect(next.toProps().onHandQty).toBe(7);
      expect(next.toProps().weightedAverageCost).toBe(5);
    });

    it('does not touch onOrderQty or reservedQty', () => {
      const b = balance({ onHandQty: 10, reservedQty: 4, onOrderQty: 6 });
      const next = b.adjust(-2).toProps();
      expect(next.reservedQty).toBe(4);
      expect(next.onOrderQty).toBe(6);
    });

    it('allows reducing exactly to zero', () => {
      const b = balance({ onHandQty: 5 });
      const next = b.adjust(-5);
      expect(next.toProps().onHandQty).toBe(0);
    });

    it('throws BAD_REQUEST when the result would be negative', () => {
      const b = balance({ onHandQty: 5 });
      expect(() => b.adjust(-10)).toThrow(ErrorException);
    });
  });

  describe('invariants', () => {
    it('throws when deltaQty is zero', () => {
      const b = balance();
      expect(() => b.adjust(0)).toThrow(ErrorException);
    });
  });
});
