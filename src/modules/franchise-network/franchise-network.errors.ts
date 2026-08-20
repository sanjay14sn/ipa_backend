import { ErrorException } from "@shared/errors/error-exception";

export class FranchiseInvalidTransitionError extends ErrorException {
  constructor(action: string, status: string) {
    super("INVALID_STATE", `Cannot ${action} franchise in status ${status}`);
  }
}

export class ProgramRequestInvalidTransitionError extends ErrorException {
  constructor(action: string, status: string) {
    super(
      "INVALID_STATE",
      `Cannot ${action} program request in status ${status}`,
    );
  }
}

// ── hard delete ─────────────────────────────────────────────────────────────

export class FranchiseNotFoundError extends ErrorException {
  constructor() {
    super("FRANCHISE_NOT_FOUND");
  }
}

/** The delete guard: names what is still attached so the admin can act on it. */
export class FranchiseDeletionBlockedError extends ErrorException {
  constructor(blockers: string[]) {
    super(
      "CONFLICT",
      `This franchise still has ${blockers.join(", ")}. Only franchises with no students, course instructors, agreements or orders can be deleted.`,
    );
  }
}

/** DB-level RESTRICT the pre-checks did not anticipate (schema drift). */
export class FranchiseDeletionReferencedError extends ErrorException {
  constructor() {
    super(
      "CONFLICT",
      "This franchise is still referenced by other records and cannot be deleted.",
    );
  }
}
