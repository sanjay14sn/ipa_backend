import { ErrorException } from '@shared/errors/error-exception';

export class AdminNotFoundDomainError extends ErrorException {
  constructor() {
    super('ADMIN_NOT_FOUND');
  }
}
