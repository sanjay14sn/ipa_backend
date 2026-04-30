import { Injectable } from '@nestjs/common';
import { InventorySupplierSourceRecord } from '../source-persistence/inventory-supplier-source.model';
import { ProcurementSupplier } from '../persistence/supplier.model';
import { SupplierItemTerm } from '../persistence/supplier-item-term.model';

@Injectable()
export class ProcurementBootstrapRepository {
  async backfillSupplierCodes() {
    const suppliers = (await ProcurementSupplier.findAll({
      order: [['id', 'ASC']],
    } as any)) as ProcurementSupplier[];

    for (const supplier of suppliers) {
      if (supplier.code?.trim()) {
        continue;
      }

      await supplier.update({
        code: `SUP-${String(supplier.id).padStart(4, '0')}`,
      } as any);
    }
  }

  async hasSupplierTerms() {
    return (await SupplierItemTerm.count()) > 0;
  }

  async seedSupplierTermsFromSource() {
    const sourceTerms = (await InventorySupplierSourceRecord.findAll({
      order: [['id', 'ASC']],
    } as any)) as InventorySupplierSourceRecord[];

    if (sourceTerms.length === 0) {
      return 0;
    }

    await SupplierItemTerm.bulkCreate(
      sourceTerms.map((term) => ({
        supplierId: term.supplierId,
        inventoryItemId: term.inventoryId,
        supplierSku: null,
        isPreferred: term.isPrimary ?? false,
        currentUnitCost: Number(term.costPrice ?? 0),
        leadTimeDays: 0,
        moq: 0,
        casePack: 0,
      })) as any,
    );

    return sourceTerms.length;
  }
}
