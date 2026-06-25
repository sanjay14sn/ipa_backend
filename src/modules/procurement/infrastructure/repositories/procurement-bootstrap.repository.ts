import { Injectable } from "@nestjs/common";
import { ProcurementSupplier } from "../persistence/supplier.model";

@Injectable()
export class ProcurementBootstrapRepository {
  async backfillSupplierCodes() {
    const suppliers = (await ProcurementSupplier.findAll({
      order: [["id", "ASC"]],
    } as any)) as ProcurementSupplier[];

    for (const supplier of suppliers) {
      if (supplier.code?.trim()) {
        continue;
      }

      await supplier.update({
        code: `SUP-${String(supplier.id).padStart(4, "0")}`,
      } as any);
    }
  }

  /**
   * The single supplier representing HQ / the central warehouse. Regional admins
   * raise their warehouse-restock POs against this supplier (they communicate
   * with HQ offline and receive the PO themselves). Idempotent.
   */
  async ensureHqSupplier(): Promise<void> {
    const existing = await ProcurementSupplier.findOne({
      where: { code: "HQ_SUPPLIER" } as any,
    } as any);
    if (existing) return;
    await ProcurementSupplier.create({
      code: "HQ_SUPPLIER",
      name: "HQ / Central Warehouse",
      isActive: true,
    } as any);
  }
}
