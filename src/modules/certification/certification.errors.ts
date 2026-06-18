import { ErrorException } from "../../shared-kernel/errors/error-exception";

export class CertificateIneligibleInstructorError extends ErrorException {
  constructor() {
    super(
      "BAD_REQUEST",
      "Selected course instructor is not eligible for this student level",
    );
  }
}

export class CertificateStudentMismatchError extends ErrorException {
  constructor() {
    super(
      "BAD_REQUEST",
      "One or more students do not belong to this franchise or are not at the submitted program/level",
    );
  }
}

export class CertificateCompletionDateError extends ErrorException {
  constructor() {
    super('BAD_REQUEST', 'Completion date is before the required course duration end or is in the future');
  }
}

export class CertificateStudentNotEligibleError extends ErrorException {
  constructor() {
    super('BAD_REQUEST', 'Student not eligible for certificate request');
  }
}
