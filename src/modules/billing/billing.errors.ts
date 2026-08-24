import { ErrorException } from "@shared/errors/error-exception";

export class PaymentAlreadySettledError extends ErrorException {
  constructor() {
    super("INVALID_STATE", "Payment is already settled");
  }
}

// ── admin offline lump-sum fee collection ────────────────────────────────────

export class ManualPaymentDateInFutureError extends ErrorException {
  constructor() {
    super("BAD_REQUEST", "paidAt cannot be in the future");
  }
}

export class AgreementNotFoundForPaymentError extends ErrorException {
  constructor() {
    super("NOT_FOUND", "Agreement not found");
  }
}

export class AgreementFeeOnInstallmentPlanError extends ErrorException {
  constructor() {
    super(
      "INVALID_STATE",
      "Agreement fee is on an installment plan — record the payment against its schedule items",
    );
  }
}

export class AgreementFeeAlreadyRecordedError extends ErrorException {
  constructor(message = "Agreement payment has already been recorded") {
    super("INVALID_STATE", message);
  }
}

export class AgreementHasNoPayableFeeError extends ErrorException {
  constructor() {
    super("BAD_REQUEST", "Agreement has no payable amount");
  }
}

export class UnsupportedAgreementKindForPaymentError extends ErrorException {
  constructor() {
    super("INVALID_STATE", "Unsupported agreement kind for payment");
  }
}
