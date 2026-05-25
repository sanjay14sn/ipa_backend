import { ErrorException } from "@shared/errors/error-exception";

export class InventoryItemValidator {
  static assertName(name: string) {
    if (!name?.trim()) {
      throw new ErrorException(
        "BAD_REQUEST",
        "Inventory item name is required",
      );
    }
  }

  static assertSku(sku: string) {
    if (!sku?.trim()) {
      throw new ErrorException("BAD_REQUEST", "Inventory SKU is required");
    }
  }
}
