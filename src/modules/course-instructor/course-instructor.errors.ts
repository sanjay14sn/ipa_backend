import { ErrorException } from "../../shared-kernel/errors/error-exception";

export class CiInvalidTransitionError extends ErrorException {
  constructor(action: string, status: string) {
    super(
      "INVALID_STATE",
      `Cannot ${action} CI application in status ${status}`,
    );
  }
}
