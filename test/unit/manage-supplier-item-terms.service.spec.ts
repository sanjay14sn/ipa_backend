import { ManageSupplierItemTermsService } from '@procurement/application/services/manage-supplier-item-terms.service';
import { SupplierAggregate } from '@procurement/domain/entities/supplier.aggregate';
import { ISupplierRepository } from '@procurement/domain/interfaces/i-supplier.repository';
import { SupplierNotFoundError } from '@procurement/procurement.errors';

describe('ManageSupplierItemTermsService', () => {
  function makeSupplier() {
    return SupplierAggregate.create({
      code: 'c',
      name: 'n',
      isActive: true,
      sourcingTerms: [],
    }).withId(1);
  }

  it('bulkUpsert calls update once and persists two sourcing terms for two lines', async () => {
    const supplier = makeSupplier();
    const findById = jest.fn().mockResolvedValue(supplier);
    const update = jest.fn().mockImplementation(async (agg: SupplierAggregate) => agg);
    const repo: Pick<ISupplierRepository, 'findById' | 'update'> = {
      findById,
      update,
    };

    const service = new ManageSupplierItemTermsService(
      repo as unknown as ISupplierRepository,
    );

    const result = await service.bulkUpsert({
      supplierId: 1,
      lines: [
        { inventoryItemId: 10, supplierSku: 'sku-a' },
        { inventoryItemId: 20, isPreferred: true },
      ],
    });

    expect(findById).toHaveBeenCalledWith(1);
    expect(update).toHaveBeenCalledTimes(1);
    const saved = update.mock.calls[0][0] as SupplierAggregate;
    expect(saved.toProps().sourcingTerms).toHaveLength(2);
    expect(result).toEqual({ updated: 2 });
  });

  it('bulkUpsert throws SupplierNotFoundError when supplier is missing', async () => {
    const findById = jest.fn().mockResolvedValue(null);
    const update = jest.fn();
    const repo: Pick<ISupplierRepository, 'findById' | 'update'> = {
      findById,
      update,
    };

    const service = new ManageSupplierItemTermsService(
      repo as unknown as ISupplierRepository,
    );

    await expect(
      service.bulkUpsert({
        supplierId: 99,
        lines: [{ inventoryItemId: 1 }],
      }),
    ).rejects.toBeInstanceOf(SupplierNotFoundError);

    expect(update).not.toHaveBeenCalled();
  });
});
