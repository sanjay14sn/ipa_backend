import { ErrorException } from "@shared/errors/error-exception";

export class ReceivablePlanNotFoundError extends ErrorException {
  constructor() {
    super("NOT_FOUND", "Receivable plan not found");
  }
}

export class ReceivableItemNotFoundError extends ErrorException {
  constructor() {
    super("NOT_FOUND", "Receivable item not found");
  }
}

export class InvalidReceivablePlanStateError extends ErrorException {
  constructor(message: string) {
    super("INVALID_STATE", message);
  }
}

export class ReceivableAccessForbiddenError extends ErrorException {
  constructor() {
    super("FORBIDDEN", "Receivable plan belongs to another franchisee");
  }
}

/** The plan is frozen/closed by the agreement lifecycle — items are inert. */
export class ReceivablePlanFrozenError extends ErrorException {
  constructor() {
    super(
      "INVALID_STATE",
      "Receivable plan is frozen or closed by the agreement lifecycle",
    );
  }
}

/** Sequential plans unlock strictly in order — earlier fees must settle first. */
export class ReceivableItemSequenceLockedError extends ErrorException {
  constructor() {
    super(
      "INVALID_STATE",
      "Previous training fee must be paid or waived first",
    );
  }
}

/** Training plans are immutable once any item has settled. */
export class TrainingPlanImmutableError extends ErrorException {
  constructor() {
    super(
      "INVALID_STATE",
      "Training-fee plan cannot be replaced after a payment or waiver",
    );
  }
}

/** Fee plans are immutable once any item has settled. */
export class ReceivablePlanImmutableError extends ErrorException {
  constructor() {
    super(
      "INVALID_STATE",
      "Fee plan cannot be rebuilt after a payment or waiver has been recorded",
    );
  }
}
