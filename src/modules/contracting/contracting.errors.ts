import { ErrorException } from "@shared/errors/error-exception";

export class AgreementNotFoundError extends ErrorException {
  constructor() {
    super("NOT_FOUND", "Agreement not found");
  }
}

export class AgreementPaymentAlreadyLinkedError extends ErrorException {
  constructor() {
    super("INVALID_STATE", "Agreement already linked to payment");
  }
}

export class AgreementInvalidTransitionError extends ErrorException {
  constructor(action: string, status: string) {
    super("INVALID_STATE", `Cannot ${action} agreement in status ${status}`);
  }
}

export class AgreementForbiddenError extends ErrorException {
  constructor() {
    super("FORBIDDEN", "Agreement does not belong to franchisee");
  }
}

export class FranchiseKitDispatchNotAllowedError extends ErrorException {
  constructor(message: string) {
    super("CONFLICT", message);
  }
}

export class CannotVoidSignedAgreementError extends ErrorException {
  constructor() {
    super("INVALID_STATE", "Cannot void a signed agreement");
  }
}
