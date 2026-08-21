import { DatabaseError, ForeignKeyConstraintError } from '@sequelize/core';
import { InventoryQueryService } from '../../src/modules/inventory-management/application/services/inventory-query.service';

// Catalog item delete: config children (kit rows, template assignments,
// balances) are cleared in the same transaction as the destroy, so a delete
// blocked by transactional history (stock movements, order lines, procurement
// lines — RESTRICT FKs) rolls everything back and surfaces a friendly
// conflict. Both PG wire shapes (23503 pre-18, 23001 on 18+) must map.
describe('InventoryQueryService.deleteItem', () => {
  beforeEach(() => jest.clearAllMocks());

  function makeService() {
    const txn = { id: 'TXN' };
    const transactions = { run: jest.fn(async (fn: any) => fn(txn)) };
    const inventoryItems = { destroy: jest.fn().mockResolvedValue(1) };
    const inventoryBalances = { deleteByItemId: jest.fn().mockResolvedValue(undefined) };
    const levelTemplates = { deleteByItemId: jest.fn().mockResolvedValue(undefined) };
    const ciLevelTemplates = { deleteByItemId: jest.fn().mockResolvedValue(undefined) };
    const programKits = {
      findIdsByItemId: jest.fn().mockResolvedValue([31, 32]),
      deleteByItemId: jest.fn().mockResolvedValue(undefined),
    };
    const franchiseProgramKits = {
      deleteByProgramKitIds: jest.fn().mockResolvedValue(undefined),
    };
    const service = new InventoryQueryService(
      transactions as any,
      {} as any, // programRepo
      {} as any, // levelRepo
      {} as any, // ciTrainingLevels
      {} as any, // franchiseRepo
      {} as any, // contracting reader
      inventoryItems as any,
      inventoryBalances as any,
      levelTemplates as any,
      ciLevelTemplates as any,
      programKits as any,
      franchiseProgramKits as any,
    );
    return {
      service,
      txn,
      inventoryItems,
      inventoryBalances,
      levelTemplates,
      ciLevelTemplates,
      programKits,
      franchiseProgramKits,
    };
  }

  it('clears kit rows, template assignments and balances, then destroys — all on one transaction', async () => {
    const {
      service,
      txn,
      inventoryItems,
      inventoryBalances,
      levelTemplates,
      ciLevelTemplates,
      programKits,
      franchiseProgramKits,
    } = makeService();
    const out = await service.deleteItem(5);
    // Kit lookup keys on the ITEM id (a past bug passed it as a program id,
    // deleting franchise selections of an unrelated program).
    expect(programKits.findIdsByItemId).toHaveBeenCalledWith(5);
    expect(franchiseProgramKits.deleteByProgramKitIds).toHaveBeenCalledWith(
      [31, 32],
      { transaction: txn },
    );
    expect(programKits.deleteByItemId).toHaveBeenCalledWith(5, {
      transaction: txn,
    });
    expect(levelTemplates.deleteByItemId).toHaveBeenCalledWith(5, {
      transaction: txn,
    });
    expect(ciLevelTemplates.deleteByItemId).toHaveBeenCalledWith(5, {
      transaction: txn,
    });
    expect(inventoryBalances.deleteByItemId).toHaveBeenCalledWith(5, {
      transaction: txn,
    });
    expect(inventoryItems.destroy).toHaveBeenCalledWith(
      { id: 5 },
      { transaction: txn },
    );
    expect(out).toEqual({ message: 'Inventory item deleted' });
  });

  it('maps ForeignKeyConstraintError (PG < 18) to the has-history conflict', async () => {
    const { service, inventoryItems } = makeService();
    inventoryItems.destroy.mockRejectedValue(
      new ForeignKeyConstraintError({
        message: 'violates foreign key constraint',
        cause: Object.assign(new Error('violates foreign key constraint'), {
          sql: 'DELETE FROM "inventory_items"',
        }),
      }),
    );
    await expect(service.deleteItem(5)).rejects.toThrow(
      /order, stock or procurement history/,
    );
  });

  it('maps SQLSTATE 23001 (PG 18+ RESTRICT) to the has-history conflict', async () => {
    const { service, inventoryItems } = makeService();
    const pgErr = Object.assign(
      new Error(
        'update or delete on table "inventory_items" violates RESTRICT setting of foreign key constraint',
      ),
      { code: '23001' },
    );
    inventoryItems.destroy.mockRejectedValue(new DatabaseError(pgErr as any));
    await expect(service.deleteItem(5)).rejects.toThrow(
      /order, stock or procurement history/,
    );
  });

  it('rethrows unrelated database errors untouched', async () => {
    const { service, inventoryItems } = makeService();
    const pgErr = Object.assign(new Error('numeric field overflow'), {
      code: '22003',
    });
    inventoryItems.destroy.mockRejectedValue(new DatabaseError(pgErr as any));
    await expect(service.deleteItem(5)).rejects.toThrow(
      /numeric field overflow/,
    );
  });
});
