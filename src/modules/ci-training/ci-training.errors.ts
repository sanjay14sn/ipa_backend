import { ErrorException } from "../../shared-kernel/errors/error-exception";

export class CITrainingAssignmentInvalidStateError extends ErrorException {
  constructor(action: string) {
    super(
      "INVALID_STATE",
      `Assignment cannot be ${action} in its current status`,
    );
  }
}
