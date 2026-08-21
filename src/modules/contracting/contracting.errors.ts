import { ErrorException } from "@shared/errors/error-exception";

export class AgreementNotFoundError extends ErrorException {
  constructor() {
    super("NOT_FOUND", "Agreement not found");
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

/**
 * The DB's one-live-agreement invariant fired (partial unique indexes
 * uq_agreements_current / uq_agreements_current_ci — Postgres 23505).
 */
export class AgreementScopeConflictError extends ErrorException {
  constructor() {
    super("CONFLICT", "A live agreement already exists for this scope");
  }
}

export class AgreementSignatoryOrderError extends ErrorException {
  constructor(role: string) {
    super("INVALID_STATE", `Earlier signatories must sign before ${role}`);
  }
}

export class AgreementSignatoryAlreadySignedError extends ErrorException {
  constructor(role: string) {
    super("INVALID_STATE", `${role} has already signed this agreement`);
  }
}

export class AgreementNotRenewableError extends ErrorException {
  constructor(message: string) {
    super("INVALID_STATE", message);
  }
}

export class AgreementAlreadySignedError extends ErrorException {
  constructor() {
    super(
      "INVALID_STATE",
      "Agreement has already been signed and can no longer be edited",
    );
  }
}

export class InvalidAgreementTermsError extends ErrorException {
  constructor(message: string) {
    super("BAD_REQUEST", message);
  }
}

/** Free activation was requested for an agreement that carries a payable fee. */
export class AgreementNotZeroFeeError extends ErrorException {
  constructor() {
    super(
      "INVALID_STATE",
      "This agreement has a payable franchise fee — use the payment flow",
    );
  }
}
