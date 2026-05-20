import { ErrorException } from '@shared/errors/error-exception';
import { StockAdjustmentAggregate } from '@inventory-management/domain/entities/stock-adjustment.aggregate';

describe('StockAdjustmentAggregate.create', () => {
  const base = {
    inventoryItemId: 1,
    locationId: 1,
    deltaQty: 5,
    reason: 'physical recount',
    unitCost: null as number | null,
    adjustedBy: 99,
  };

  it('creates a valid adjustment with positive delta', () => {
    const agg = StockAdjustmentAggregate.create(base);
    expect(agg.toProps().deltaQty).toBe(5);
    expect(agg.toProps().reason).toBe('physical recount');
    expect(agg.toProps().unitCost).toBeNull();
  });

  it('creates a valid adjustment with negative delta', () => {
    const agg = StockAdjustmentAggregate.create({ ...base, deltaQty: -3 });
    expect(agg.toProps().deltaQty).toBe(-3);
  });

  it('throws when deltaQty is zero', () => {
    expect(() => StockAdjustmentAggregate.create({ ...base, deltaQty: 0 })).toThrow(
      ErrorException,
    );
  });

  it('throws when deltaQty is not an integer', () => {
    expect(() =>
      StockAdjustmentAggregate.create({ ...base, deltaQty: 1.5 as any }),
    ).toThrow(ErrorException);
  });

  it('throws when reason is empty', () => {
    expect(() => StockAdjustmentAggregate.create({ ...base, reason: '' })).toThrow(
      ErrorException,
    );
  });

  it('throws when reason is whitespace only', () => {
    expect(() =>
      StockAdjustmentAggregate.create({ ...base, reason: '   ' }),
    ).toThrow(ErrorException);
  });

  it('throws when reason exceeds 500 characters', () => {
    const longReason = 'x'.repeat(501);
    expect(() =>
      StockAdjustmentAggregate.create({ ...base, reason: longReason }),
    ).toThrow(ErrorException);
  });

  it('throws when unitCost is negative', () => {
    expect(() =>
      StockAdjustmentAggregate.create({ ...base, unitCost: -1 }),
    ).toThrow(ErrorException);
  });

  it('throws when unitCost is set on a negative adjustment', () => {
    expect(() =>
      StockAdjustmentAggregate.create({ ...base, deltaQty: -3, unitCost: 10 }),
    ).toThrow(ErrorException);
  });

  it('accepts unitCost of 0 on positive adjustment', () => {
    const agg = StockAdjustmentAggregate.create({ ...base, unitCost: 0 });
    expect(agg.toProps().unitCost).toBe(0);
  });
});
