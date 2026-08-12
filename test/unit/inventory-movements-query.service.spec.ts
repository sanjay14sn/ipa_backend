import { InventoryMovementsQueryService } from '../../src/modules/inventory-management/application/services/inventory-movements-query.service';
import { InventoryItemNotFoundError } from '../../src/modules/inventory-management/inventory-management.errors';
import { StockMovementAggregate } from '../../src/modules/inventory-management/domain/entities/stock-movement.aggregate';
import {
  StockMovementBucket,
  StockMovementReason,
} from '../../src/shared-kernel/enums/domain.enums';

function makeDeps(overrides: Record<string, any> = {}) {
  return {
    inventoryItems: {
      findById: jest.fn().mockResolvedValue({ id: 7 }),
    },
    movements: {
      findPaginatedByItem: jest.fn().mockResolvedValue({ rows: [], total: 0 }),
      summarizeOnHandByItem: jest.fn().mockResolvedValue([]),
    },
    orderRefs: { getOrderDisplayRefs: jest.fn().mockResolvedValue([]) },
    receiptRefs: { getReceiptDisplayRefs: jest.fn().mockResolvedValue([]) },
    adminRefs: { getAdminDisplayRefs: jest.fn().mockResolvedValue([]) },
    inventoryQueries: { listFiltered: jest.fn().mockResolvedValue([]) },
    ...overrides,
  };
}

function makeService(d: ReturnType<typeof makeDeps>) {
  return new InventoryMovementsQueryService(
    d.inventoryItems as any,
    d.movements as any,
    d.orderRefs as any,
    d.receiptRefs as any,
    d.adminRefs as any,
    d.inventoryQueries as any,
  );
}

const baseQuery = {
  inventoryItemId: 7,
  fromDate: '2026-07-01',
  toDate: '2026-08-11',
};

describe('InventoryMovementsQueryService', () => {
  it('404s for an unknown inventory item', async () => {
    const d = makeDeps({
      inventoryItems: { findById: jest.fn().mockResolvedValue(null) },
    });
    await expect(makeService(d).execute(baseQuery, 1)).rejects.toBeInstanceOf(
      InventoryItemNotFoundError,
    );
  });

  it('rejects an inverted range', async () => {
    const d = makeDeps();
    await expect(
      makeService(d).execute(
        { ...baseQuery, fromDate: '2026-08-12', toDate: '2026-08-11' },
        1,
      ),
    ).rejects.toThrow('fromDate must be on or before toDate');
    expect(d.movements.findPaginatedByItem).not.toHaveBeenCalled();
  });

  it('rejects a range wider than 366 days', async () => {
    const d = makeDeps();
    await expect(
      makeService(d).execute(
        { ...baseQuery, fromDate: '2025-01-01', toDate: '2026-08-11' },
        1,
      ),
    ).rejects.toThrow('Date range cannot exceed 366 days');
  });

  it('queries IST day bounds, pins the location, and clamps the limit', async () => {
    const d = makeDeps();
    await makeService(d).execute({ ...baseQuery, limit: 5000 }, 3);
    const q = d.movements.findPaginatedByItem.mock.calls[0][0];
    expect(q.locationId).toBe(3);
    expect(q.limit).toBe(100);
    expect(q.from.toISOString()).toBe('2026-06-30T18:30:00.000Z');
    expect(q.to.toISOString()).toBe('2026-08-11T18:29:59.999Z');
  });

  it('resolves order/receipt/actor display refs onto the rows', async () => {
    const rows = [
      StockMovementAggregate.reconstitute({
        id: 1,
        inventoryItemId: 7,
        locationId: 1,
        movementType: StockMovementReason.ORDER_FULFILL,
        bucket: StockMovementBucket.ON_HAND,
        deltaQty: -4,
        onHandAfter: 96,
        orderId: 42,
        shipmentId: 9,
        purchaseReceiptId: null,
        stockAdjustmentId: null,
        actorAdminId: null,
        note: null,
        backfilled: false,
        occurredAt: new Date('2026-08-05T10:00:00Z'),
      }),
      StockMovementAggregate.reconstitute({
        id: 2,
        inventoryItemId: 7,
        locationId: 1,
        movementType: StockMovementReason.MANUAL_ADJUSTMENT,
        bucket: StockMovementBucket.ON_HAND,
        deltaQty: 10,
        onHandAfter: 100,
        orderId: null,
        shipmentId: null,
        purchaseReceiptId: null,
        stockAdjustmentId: 5,
        actorAdminId: 1,
        note: 'Cycle count correction',
        backfilled: false,
        occurredAt: new Date('2026-08-01T10:00:00Z'),
      }),
    ];
    const d = makeDeps({
      movements: {
        findPaginatedByItem: jest.fn().mockResolvedValue({ rows, total: 2 }),
      },
      orderRefs: {
        getOrderDisplayRefs: jest.fn().mockResolvedValue([
          { orderId: 42, referenceId: 'ORD-2026-0142', franchiseName: 'Jaipur West' },
        ]),
      },
      adminRefs: {
        getAdminDisplayRefs: jest
          .fn()
          .mockResolvedValue([{ adminId: 1, name: 'Priya Nair' }]),
      },
    });

    const result = await makeService(d).execute(baseQuery, 1);

    expect(d.orderRefs.getOrderDisplayRefs).toHaveBeenCalledWith([42]);
    expect(d.adminRefs.getAdminDisplayRefs).toHaveBeenCalledWith([1]);
    expect(result.total).toBe(2);
    expect(result.rows[0].order).toEqual({
      id: 42,
      referenceId: 'ORD-2026-0142',
      franchiseName: 'Jaipur West',
    });
    expect(result.rows[0].actorName).toBeNull();
    expect(result.rows[1].order).toBeNull();
    expect(result.rows[1].actorName).toBe('Priya Nair');
    expect(result.rows[1].note).toBe('Cycle count correction');
  });

  describe('exportSummaryCsv', () => {
    it('emits one row per filtered item, zeros for items without movements', async () => {
      const d = makeDeps({
        inventoryQueries: {
          listFiltered: jest.fn().mockResolvedValue([
            {
              id: 1,
              name: 'Student Abacus, 17 rod',
              sku: 'AB-1',
              category: 'Equipment',
              isActive: true,
              onHandQty: 50,
            },
            {
              id: 2,
              name: 'Workbook',
              sku: 'BK-1',
              category: null,
              isActive: false,
              onHandQty: 0,
            },
          ]),
        },
        movements: {
          findPaginatedByItem: jest.fn(),
          summarizeOnHandByItem: jest.fn().mockResolvedValue([
            {
              inventoryItemId: 1,
              increaseCount: 2,
              increaseQty: 120,
              decreaseCount: 1,
              decreaseQty: -30,
            },
          ]),
        },
      });

      const csv = await makeService(d).exportSummaryCsv(
        { fromDate: '2026-07-01', toDate: '2026-08-11', programId: 3 },
        1,
      );

      expect(d.inventoryQueries.listFiltered).toHaveBeenCalledWith(
        expect.objectContaining({ programId: 3 }),
        1,
      );
      expect(d.movements.summarizeOnHandByItem).toHaveBeenCalledWith(
        expect.objectContaining({ inventoryItemIds: [1, 2], locationId: 1 }),
      );
      const lines = csv.trim().split('\r\n');
      expect(lines).toHaveLength(3);
      expect(lines[0]).toContain('Increase Movements');
      expect(lines[1]).toBe(
        '"Student Abacus, 17 rod",AB-1,Equipment,Active,50,2,120,1,30,90',
      );
      expect(lines[2]).toBe('Workbook,BK-1,Uncategorized,Inactive,0,0,0,0,0,0');
    });

    it('rejects an inverted range without touching the catalog', async () => {
      const d = makeDeps();
      await expect(
        makeService(d).exportSummaryCsv(
          { fromDate: '2026-08-12', toDate: '2026-08-11' },
          1,
        ),
      ).rejects.toThrow('fromDate must be on or before toDate');
      expect(d.inventoryQueries.listFiltered).not.toHaveBeenCalled();
    });
  });
});
