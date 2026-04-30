import { ErrorException } from '@shared/errors/error-exception';

export class FranchiseeAlreadyInactiveError extends ErrorException {
  constructor() {
    super('INVALID_STATE', 'Franchisee already inactive');
  }
}
