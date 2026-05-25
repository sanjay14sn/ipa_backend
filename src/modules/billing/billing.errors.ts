import { ErrorException } from "@shared/errors/error-exception";

export class PaymentAlreadySettledError extends ErrorException {
  constructor() {
    super("INVALID_STATE", "Payment is already settled");
  }
}
