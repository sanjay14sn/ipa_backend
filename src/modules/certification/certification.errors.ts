import { ErrorException } from '../../shared-kernel/errors/error-exception';

export class CertificateNotFoundError extends ErrorException {
  constructor() {
    super('NOT_FOUND', 'Certificate not found');
  }
}

export class CertificateAlreadyProcessedError extends ErrorException {
  constructor() {
    super('INVALID_STATE', 'Certificate has already been approved or rejected');
  }
}

export class CertificateTemplateNotFoundError extends ErrorException {
  constructor() {
    super('CERTIFICATE_TEMPLATE_NOT_FOUND', 'No active certificate template found for this program');
  }
}

export class CertificateIneligibleInstructorError extends ErrorException {
  constructor() {
    super('BAD_REQUEST', 'Selected course instructor is not eligible for this student level');
  }
}

export class CertificateStudentMismatchError extends ErrorException {
  constructor() {
    super('BAD_REQUEST', 'One or more students do not belong to this franchise or are not at the submitted program/level');
  }
}

export class CertificatePdfGenerationError extends ErrorException {
  constructor() {
    super('CERTIFICATE_PDF_GENERATION_FAILED', 'Certificate PDF could not be generated');
  }
}
