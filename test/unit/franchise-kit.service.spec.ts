import { FranchiseKitService } from '@inventory-management/application/services/franchise-kit.service';

type TemplateRow = {
  id: number;
  inventoryItemId: number;
  defaultQuantity: number;
  isActive: boolean;
};

type SelectionRow = {
  id: number;
  franchiseId: string;
  franchiseKitItemId: number;
  quantity: number;
  unitPriceOverride: number | null;
};

type ItemRow = { id: number; unitPrice: number; isActive: boolean };

function makeDeps(input: {
  templateRows?: TemplateRow[];
  selectionRows?: SelectionRow[];
  inventoryItems?: ItemRow[];
}) {
  const transactionService = {
    run: jest.fn(async <T,>(fn: (t: unknown) => Promise<T>) => fn({})),
  };
  const franchiseRepo = {
    findById: jest.fn(async () => ({ id: 'AP_DL_001' })),
  };
  const inventoryItems = {
    findById: jest.fn(async (id: number) =>
      (input.inventoryItems ?? []).find((row) => row.id === id) ?? null,
    ),
    findByIds: jest.fn(async (ids: number[]) =>
      (input.inventoryItems ?? []).filter((row) => ids.includes(row.id)),
    ),
  };
  const kitItems = {
    findAllOrdered: jest.fn(async () => input.templateRows ?? []),
    findActiveItems: jest.fn(async () =>
      (input.templateRows ?? []).filter((row) => row.isActive),
    ),
    findByIds: jest.fn(async (ids: number[]) =>
      (input.templateRows ?? []).filter((row) => ids.includes(row.id)),
    ),
    findByInventoryItemId: jest.fn(async () => null),
    findById: jest.fn(async (id: number) =>
      (input.templateRows ?? []).find((row) => row.id === id) ?? null,
    ),
    create: jest.fn(),
    updateKitItem: jest.fn(),
    deleteByIds: jest.fn(),
  };
  const kitSelections = {
    findByFranchiseId: jest.fn(async () => input.selectionRows ?? []),
    bulkCreateSelections: jest.fn(async () => undefined),
    deleteByIds: jest.fn(async () => undefined),
    deleteByFranchiseKitItemId: jest.fn(async () => undefined),
  };
  return { transactionService, franchiseRepo, inventoryItems, kitItems, kitSelections };
}

function makeService(deps: ReturnType<typeof makeDeps>) {
  return new FranchiseKitService(
    deps.transactionService as any,
    deps.franchiseRepo as any,
    deps.inventoryItems as any,
    deps.kitItems as any,
    deps.kitSelections as any,
  );
}

describe('FranchiseKitService', () => {
  describe('seedFranchiseKit', () => {
    it('seeds active template items with default quantity and no price override', async () => {
      const deps = makeDeps({
        templateRows: [
          { id: 1, inventoryItemId: 100, defaultQuantity: 2, isActive: true },
          { id: 2, inventoryItemId: 200, defaultQuantity: 1, isActive: false },
        ],
        selectionRows: [],
      });
      const service = makeService(deps);

      await service.seedFranchiseKit('AP_DL_001', 5);

      expect(deps.kitSelections.bulkCreateSelections).toHaveBeenCalledTimes(1);
      const rows = (deps.kitSelections.bulkCreateSelections.mock
        .calls[0] as unknown[])[0];
      expect(rows).toEqual([
        {
          franchiseId: 'AP_DL_001',
          franchiseKitItemId: 1,
          quantity: 2,
          unitPriceOverride: null,
        },
      ]);
    });

    it('is a no-op when selections already exist', async () => {
      const deps = makeDeps({
        templateRows: [
          { id: 1, inventoryItemId: 100, defaultQuantity: 2, isActive: true },
        ],
        selectionRows: [
          {
            id: 9,
            franchiseId: 'AP_DL_001',
            franchiseKitItemId: 1,
            quantity: 5,
            unitPriceOverride: null,
          },
        ],
      });
      const service = makeService(deps);

      await service.seedFranchiseKit('AP_DL_001', 5);

      expect(deps.kitSelections.bulkCreateSelections).not.toHaveBeenCalled();
    });
  });

  describe('getFranchiseKitLines', () => {
    it('prices at the per-franchise override when set, else the catalog price', async () => {
      const deps = makeDeps({
        templateRows: [
          { id: 1, inventoryItemId: 100, defaultQuantity: 1, isActive: true },
          { id: 2, inventoryItemId: 200, defaultQuantity: 1, isActive: true },
        ],
        selectionRows: [
          {
            id: 11,
            franchiseId: 'AP_DL_001',
            franchiseKitItemId: 1,
            quantity: 3,
            unitPriceOverride: 49.5,
          },
          {
            id: 12,
            franchiseId: 'AP_DL_001',
            franchiseKitItemId: 2,
            quantity: 1,
            unitPriceOverride: null,
          },
        ],
        inventoryItems: [
          { id: 100, unitPrice: 80, isActive: true },
          { id: 200, unitPrice: 120, isActive: true },
        ],
      });
      const service = makeService(deps);

      const lines = await service.getFranchiseKitLines('AP_DL_001', 5);

      expect(lines).toEqual([
        {
          franchiseKitItemId: 1,
          inventoryItemId: 100,
          quantity: 3,
          effectiveUnitPrice: 49.5,
        },
        {
          franchiseKitItemId: 2,
          inventoryItemId: 200,
          quantity: 1,
          effectiveUnitPrice: 120,
        },
      ]);
    });

    it('drops selections whose template item is inactive or inventory item is inactive', async () => {
      const deps = makeDeps({
        templateRows: [
          { id: 1, inventoryItemId: 100, defaultQuantity: 1, isActive: true },
        ],
        selectionRows: [
          {
            id: 11,
            franchiseId: 'AP_DL_001',
            franchiseKitItemId: 1,
            quantity: 1,
            unitPriceOverride: null,
          },
          {
            id: 12,
            franchiseId: 'AP_DL_001',
            franchiseKitItemId: 99, // template item no longer exists/active
            quantity: 1,
            unitPriceOverride: null,
          },
        ],
        inventoryItems: [{ id: 100, unitPrice: 80, isActive: false }],
      });
      const service = makeService(deps);

      const lines = await service.getFranchiseKitLines('AP_DL_001', 5);

      expect(lines).toEqual([]);
    });
  });
});
