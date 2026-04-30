import { ErrorException } from '@shared/errors/error-exception';

export class InventoryItemNotFoundError extends ErrorException {
  constructor() {
    super('NOT_FOUND', 'Inventory item not found');
  }
}

export class InventoryAllocationFailedError extends ErrorException {
  constructor(message = 'Inventory allocation failed') {
    super('BAD_REQUEST', message);
  }
}

export class CycleCountSessionNotFoundError extends ErrorException {
  constructor() {
    super('NOT_FOUND', 'Cycle count session not found');
  }
}
