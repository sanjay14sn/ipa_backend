import { ErrorException } from "@shared/errors/error-exception";

export class PurchaseOrderValidator {
  static assertLines(count: number) {
    if (count <= 0) {
      throw new ErrorException(
        "BAD_REQUEST",
        "Purchase order requires at least one line",
      );
    }
  }
}
