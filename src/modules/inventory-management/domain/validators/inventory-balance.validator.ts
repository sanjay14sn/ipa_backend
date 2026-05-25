import { ErrorException } from "@shared/errors/error-exception";

export class InventoryBalanceValidator {
  static assertNonNegative(quantity: number, field: string) {
    if (quantity < 0) {
      throw new ErrorException("BAD_REQUEST", `${field} cannot be negative`);
    }
  }
}
