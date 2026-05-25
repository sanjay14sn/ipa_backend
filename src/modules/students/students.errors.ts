import { ErrorException } from "../../shared-kernel/errors/error-exception";

export class StudentNotFoundError extends ErrorException {
  constructor() {
    super("STUDENT_NOT_FOUND", "Student not found");
  }
}

export class StudentInactiveError extends ErrorException {
  constructor() {
    super("INVALID_STATE", "Student is not active");
  }
}

export class StudentIdAlreadyRequestedError extends ErrorException {
  constructor() {
    super(
      "INVALID_STATE",
      "ID card has already been requested for this student",
    );
  }
}

export class StudentIdAlreadyIssuedError extends ErrorException {
  constructor() {
    super("INVALID_STATE", "ID card has already been issued for this student");
  }
}

export class StudentIdNotRequestedError extends ErrorException {
  constructor() {
    super("INVALID_STATE", "ID card has not been requested for this student");
  }
}

export class StudentLifecycleExtensionInvalidError extends ErrorException {
  constructor() {
    super("INVALID_STATE", "Lifecycle extension date must be in the future");
  }
}
