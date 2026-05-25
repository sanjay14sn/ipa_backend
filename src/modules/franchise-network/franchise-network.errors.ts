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
