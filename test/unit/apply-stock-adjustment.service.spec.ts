import { ApplyStockAdjustmentService } from '@inventory-management/application/services/apply-stock-adjustment.service';
import { InventoryBalanceAggregate } from '@inventory-management/domain/entities/inventory-balance.aggregate';
import { StockAdjustmentAggregate } from '@inventory-management/domain/entities/stock-adjustment.aggregate';
import { ErrorException } from '@shared/errors/error-exception';
import { DomainEvent } from '@shared/events/domain-events.enum';

function makeBalance(onHandQty: number, weightedAverageCost = 0) {
  return InventoryBalanceAggregate.create({
    inventoryItemId: 100,
    locationId: 1,
    onHandQty,
    reservedQty: 0,
    onOrderQty: 0,
    weightedAverageCost,
  });
}

function makeDeps(existingBalance: InventoryBalanceAggregate | null) {
  const transactions = {
    run: jest.fn(async <T,>(fn: (t: unknown) => Promise<T>) => fn({})),
  };

  const balances = {
    findByItemAndLocationForUpdate: jest.fn(async () => existingBalance),
    createAggregate: jest.fn(
      async (agg: InventoryBalanceAggregate) => agg,
    ),
    updateAggregate: jest.fn(
      async (agg: InventoryBalanceAggregate) => agg,
    ),
  };

  const stockAdjustments = {
    createAggregate: jest.fn(async (agg: StockAdjustmentAggregate) => {
      // Simulate DB-assigned id
      return StockAdjustmentAggregate.reconstitute({
        ...agg.toProps(),
        id: 555,
      });
    }),
  };

  const outbox = { publish: jest.fn(async () => undefined) };

  return { transactions, balances, stockAdjustments, outbox };
}

function makeService(deps: ReturnType<typeof makeDeps>) {
  return new ApplyStockAdjustmentService(
    deps.balances as any,
    deps.stockAdjustments as any,
    deps.outbox as any,
    deps.transactions as any,
    { recordMovements: jest.fn().mockResolvedValue(undefined) } as any,
  );
}

const baseInput = {
  inventoryItemId: 100,
  locationId: 1,
  reason: 'physical recount',
  adjustedBy: 42,
};

describe('ApplyStockAdjustmentService', () => {
  describe('positive adjustment', () => {
    it('increments onHandQty and persists an audit row', async () => {
      const deps = makeDeps(makeBalance(2));
      const service = makeService(deps);

      const result = await service.execute({
        ...baseInput,
        deltaQty: 5,
      });

      expect(result).toEqual({ stockAdjustmentId: 555 });
      expect(deps.balances.updateAggregate).toHaveBeenCalledTimes(1);
      const updated = deps.balances.updateAggregate.mock.calls[0][0] as InventoryBalanceAggregate;
      expect(updated.toProps().onHandQty).toBe(7);
      expect(deps.stockAdjustments.createAggregate).toHaveBeenCalledTimes(1);
    });

    it('publishes INVENTORY_MANAGEMENT_STOCK_ADJUSTED on positive delta', async () => {
      const deps = makeDeps(makeBalance(2));
      const service = makeService(deps);

      await service.execute({ ...baseInput, deltaQty: 5 });

      expect(deps.outbox.publish).toHaveBeenCalledTimes(1);
      expect(deps.outbox.publish).toHaveBeenCalledWith(
        expect.objectContaining({
          eventName: DomainEvent.INVENTORY_MANAGEMENT_STOCK_ADJUSTED,
          aggregateName: 'stock-adjustment',
          aggregateId: 555,
        }),
      );
    });

    it('creates a zero balance first when none exists for a positive adjustment', async () => {
      const deps = makeDeps(null);
      // createAggregate returns the created balance
      deps.balances.createAggregate.mockImplementation(
        async (agg: InventoryBalanceAggregate) => agg,
      );
      const service = makeService(deps);

      await service.execute({ ...baseInput, deltaQty: 10 });

      expect(deps.balances.createAggregate).toHaveBeenCalledTimes(1);
      const seedBalance = deps.balances.createAggregate.mock.calls[0][0] as InventoryBalanceAggregate;
      expect(seedBalance.toProps().onHandQty).toBe(0);

      const updated = deps.balances.updateAggregate.mock.calls[0][0] as InventoryBalanceAggregate;
      expect(updated.toProps().onHandQty).toBe(10);
    });

    it('blends weighted average cost when unitCost is supplied', async () => {
      const deps = makeDeps(makeBalance(10, 5));
      const service = makeService(deps);

      await service.execute({ ...baseInput, deltaQty: 5, unitCost: 11 });

      // 10 @ 5 = 50; +5 @ 11 = 55; total 105 / 15 = 7
      const updated = deps.balances.updateAggregate.mock.calls[0][0] as InventoryBalanceAggregate;
      expect(updated.toProps().onHandQty).toBe(15);
      expect(updated.toProps().weightedAverageCost).toBe(7);
    });

    it('leaves WAC unchanged when unitCost is omitted', async () => {
      const deps = makeDeps(makeBalance(10, 5));
      const service = makeService(deps);

      await service.execute({ ...baseInput, deltaQty: 5 });

      const updated = deps.balances.updateAggregate.mock.calls[0][0] as InventoryBalanceAggregate;
      expect(updated.toProps().onHandQty).toBe(15);
      expect(updated.toProps().weightedAverageCost).toBe(5);
    });
  });

  describe('negative adjustment', () => {
    it('reduces onHandQty without publishing the replenish event', async () => {
      const deps = makeDeps(makeBalance(10));
      const service = makeService(deps);

      await service.execute({ ...baseInput, deltaQty: -3 });

      const updated = deps.balances.updateAggregate.mock.calls[0][0] as InventoryBalanceAggregate;
      expect(updated.toProps().onHandQty).toBe(7);
      expect(deps.stockAdjustments.createAggregate).toHaveBeenCalledTimes(1);
      expect(deps.outbox.publish).not.toHaveBeenCalled();
    });

    it('rejects when no balance exists at all', async () => {
      const deps = makeDeps(null);
      const service = makeService(deps);

      await expect(
        service.execute({ ...baseInput, deltaQty: -3 }),
      ).rejects.toBeInstanceOf(ErrorException);

      expect(deps.balances.updateAggregate).not.toHaveBeenCalled();
      expect(deps.stockAdjustments.createAggregate).not.toHaveBeenCalled();
      expect(deps.outbox.publish).not.toHaveBeenCalled();
    });

    it('rejects when reducing below zero (entity invariant)', async () => {
      const deps = makeDeps(makeBalance(5));
      const service = makeService(deps);

      await expect(
        service.execute({ ...baseInput, deltaQty: -10 }),
      ).rejects.toBeInstanceOf(ErrorException);

      // adjust() throws BEFORE we persist the audit row
      expect(deps.stockAdjustments.createAggregate).not.toHaveBeenCalled();
      expect(deps.outbox.publish).not.toHaveBeenCalled();
    });
  });

  describe('input validation', () => {
    it('rejects deltaQty=0 before any DB work', async () => {
      const deps = makeDeps(makeBalance(10));
      const service = makeService(deps);

      await expect(
        service.execute({ ...baseInput, deltaQty: 0 }),
      ).rejects.toBeInstanceOf(ErrorException);

      expect(deps.transactions.run).not.toHaveBeenCalled();
    });

    it('rejects empty reason before any DB work', async () => {
      const deps = makeDeps(makeBalance(10));
      const service = makeService(deps);

      await expect(
        service.execute({ ...baseInput, reason: '   ', deltaQty: 5 }),
      ).rejects.toBeInstanceOf(ErrorException);

      expect(deps.transactions.run).not.toHaveBeenCalled();
    });
  });
});
