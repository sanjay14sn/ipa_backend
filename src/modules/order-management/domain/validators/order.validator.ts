import { ErrorException } from "@shared/errors/error-exception";

export class OrderValidator {
  static assertReference(referenceId: string) {
    if (!referenceId?.trim()) {
      throw new ErrorException("BAD_REQUEST", "Order referenceId is required");
    }
  }
}
