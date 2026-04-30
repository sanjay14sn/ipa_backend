import { ErrorException } from '@shared/errors/error-exception';

export class ReceivableTemplateNotFoundError extends ErrorException {
  constructor() {
    super('NOT_FOUND', 'Receivable template not found');
  }
}

export class ReceivablePlanNotFoundError extends ErrorException {
  constructor() {
    super('NOT_FOUND', 'Receivable plan not found');
  }
}

export class ReceivableItemNotFoundError extends ErrorException {
  constructor() {
    super('NOT_FOUND', 'Receivable item not found');
  }
}

export class InvalidReceivableTemplateError extends ErrorException {
  constructor(message: string) {
    super('BAD_REQUEST', message);
  }
}

export class InvalidReceivablePlanStateError extends ErrorException {
  constructor(message: string) {
    super('INVALID_STATE', message);
  }
}

export class ReceivableAccessForbiddenError extends ErrorException {
  constructor() {
    super('FORBIDDEN', 'Receivable plan belongs to another franchisee');
  }
}

