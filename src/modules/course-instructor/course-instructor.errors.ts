import { ErrorException } from "../../shared-kernel/errors/error-exception";

export class CiInvalidTransitionError extends ErrorException {
  constructor(action: string, status: string) {
    super(
      "INVALID_STATE",
      `Cannot ${action} CI application in status ${status}`,
    );
  }
}

// ── multi-franchise membership (attach / detach / transfer) ────────────────

export class CiNotFoundError extends ErrorException {
  constructor() {
    super("NOT_FOUND", "Course instructor not found");
  }
}

export class CiNotApprovedError extends ErrorException {
  constructor(action: string) {
    super(
      "INVALID_STATE",
      `Only approved course instructors can be ${action}`,
    );
  }
}

export class CiAdminScopeForbiddenError extends ErrorException {
  constructor() {
    super("FORBIDDEN");
  }
}

export class CiTargetFranchiseNotFoundError extends ErrorException {
  constructor() {
    super("NOT_FOUND", "Franchise not found");
  }
}

export class CiFranchiseTargetInvalidError extends ErrorException {
  constructor(reason: "no-franchisee" | "no-program-agreement") {
    super(
      "BAD_REQUEST",
      reason === "no-franchisee"
        ? "Franchise has no franchisee account — it cannot countersign a CI agreement"
        : "Franchise has no active agreement for this CI's program",
    );
  }
}

export class CiAttachStartDateInvalidError extends ErrorException {
  constructor() {
    super(
      "BAD_REQUEST",
      "agreementStartDate must be a valid date, today or in the past",
    );
  }
}

export class CiAlreadyAttachedError extends ErrorException {
  constructor() {
    super("DUPLICATE_VALUE", {
      message: "Course instructor is already attached to this franchise",
    });
  }
}

export class CiHandlerDetachError extends ErrorException {
  constructor() {
    super(
      "BAD_REQUEST",
      "The handler franchise cannot be detached — transfer ownership instead",
    );
  }
}

export class CiNotAttachedError extends ErrorException {
  constructor() {
    super("NOT_FOUND", "Course instructor is not attached to this franchise");
  }
}

export class CiAlreadyHandlerError extends ErrorException {
  constructor() {
    super("BAD_REQUEST", "This franchise is already the CI's handler");
  }
}

export class CiTransferTenureRequiredError extends ErrorException {
  constructor() {
    super(
      "BAD_REQUEST",
      "tenure is required — the CI has no live handler agreement to inherit it from",
    );
  }
}
