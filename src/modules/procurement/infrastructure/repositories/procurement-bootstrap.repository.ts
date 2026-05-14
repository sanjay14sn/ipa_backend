import { Injectable } from '@nestjs/common';
import { ProcurementSupplier } from '../persistence/supplier.model';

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
}
