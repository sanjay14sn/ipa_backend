import { ErrorException } from '@shared/errors/error-exception';
import { StockAdjustmentReasonType } from '@shared/enums/domain.enums';
import { StockAdjustmentAggregate } from '@inventory-management/domain/entities/stock-adjustment.aggregate';

describe('StockAdjustmentAggregate.create', () => {
  const base = {
    inventoryItemId: 1,
    locationId: 1,
    deltaQty: 5,
    reasonType: StockAdjustmentReasonType.CYCLE_COUNT_CORRECTION,
    reason: 'physical recount' as string | null,
    unitCost: null as number | null,
    adjustedBy: 99,
  };

  it('creates a valid adjustment with positive delta', () => {
    const agg = StockAdjustmentAggregate.create(base);
    expect(agg.toProps().deltaQty).toBe(5);
    expect(agg.toProps().reason).toBe('physical recount');
    expect(agg.toProps().unitCost).toBeNull();
  });

  it('creates a valid adjustment with negative delta on a neutral reason type', () => {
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

  it('throws on an unknown reason type', () => {
    expect(() =>
      StockAdjustmentAggregate.create({
        ...base,
        reasonType: 'NOT_A_REASON' as any,
      }),
    ).toThrow(ErrorException);
  });

  it('throws when a positive-only reason type removes stock', () => {
    expect(() =>
      StockAdjustmentAggregate.create({
        ...base,
        reasonType: StockAdjustmentReasonType.OPENING_STOCK,
        deltaQty: -3,
      }),
    ).toThrow(/can only add stock/);
  });

  it('throws when a negative-only reason type adds stock', () => {
    expect(() =>
      StockAdjustmentAggregate.create({
        ...base,
        reasonType: StockAdjustmentReasonType.DAMAGED,
        deltaQty: 3,
      }),
    ).toThrow(/can only remove stock/);
  });

  it('requires details when the reason type is OTHER', () => {
    expect(() =>
      StockAdjustmentAggregate.create({
        ...base,
        reasonType: StockAdjustmentReasonType.OTHER,
        reason: '   ',
      }),
    ).toThrow(/Details are required/);
  });

  it('accepts a null reason on a typed (non-OTHER) adjustment', () => {
    const agg = StockAdjustmentAggregate.create({ ...base, reason: null });
    expect(agg.toProps().reason).toBeNull();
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
