import { Inject, Injectable } from '@nestjs/common';
import {
  ISupplierRepository,
  SUPPLIER_REPOSITORY,
} from '../../domain/interfaces/i-supplier.repository';
import { SupplierNotFoundError } from '../../procurement.errors';
import { BulkUpsertSupplierItemTermsDto } from '../dto/bulk-upsert-supplier-item-terms.dto';
import { UpsertSupplierItemTermDto } from '../dto/upsert-supplier-item-term.dto';

@Injectable()
export class ManageSupplierItemTermsService {
  constructor(
    @Inject(SUPPLIER_REPOSITORY)
    private readonly suppliers: ISupplierRepository,
  ) {}

  async upsert(dto: UpsertSupplierItemTermDto) {
    const supplier = await this.suppliers.findById(dto.supplierId);
    if (!supplier) {
      throw new SupplierNotFoundError();
    }

    const updated = supplier.upsertItemTerm({
      inventoryItemId: dto.inventoryItemId,
      supplierSku: dto.supplierSku ?? null,
      isPreferred: dto.isPreferred ?? false,
      currentUnitCost: dto.currentUnitCost ?? 0,
      leadTimeDays: dto.leadTimeDays ?? 0,
      moq: dto.moq ?? 0,
      casePack: dto.casePack ?? 0,
    });

    const saved = await this.suppliers.update(updated);
    const term = saved
      .toProps()
      .sourcingTerms.find(
        (item) => item.inventoryItemId === dto.inventoryItemId,
      );

    return (
      term ?? {
        supplierId: dto.supplierId,
        inventoryItemId: dto.inventoryItemId,
      }
    );
  }

  async bulkUpsert(dto: BulkUpsertSupplierItemTermsDto) {
    const supplier = await this.suppliers.findById(dto.supplierId);
    if (!supplier) {
      throw new SupplierNotFoundError();
    }

    let agg = supplier;
    for (const line of dto.lines) {
      agg = agg.upsertItemTerm({
        inventoryItemId: line.inventoryItemId,
        supplierSku: line.supplierSku ?? null,
        isPreferred: line.isPreferred ?? false,
        currentUnitCost: line.currentUnitCost ?? 0,
        leadTimeDays: line.leadTimeDays ?? 0,
        moq: line.moq ?? 0,
        casePack: line.casePack ?? 0,
      });
    }

    await this.suppliers.update(agg);
    return { updated: dto.lines.length };
  }
}
