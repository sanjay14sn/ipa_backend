import { ErrorException } from "@shared/errors/error-exception";

export class SupplierNotFoundError extends ErrorException {
  constructor() {
    super("NOT_FOUND", "Supplier not found");
  }
}

export class PurchaseOrderNotFoundError extends ErrorException {
  constructor() {
    super("NOT_FOUND", "Purchase order not found");
  }
}
