import { ErrorException } from '@shared/errors/error-exception';

export class OrderNotFoundError extends ErrorException {
  constructor() {
    super('NOT_FOUND', 'Order not found');
  }
}

export class OrderAlreadyPaidError extends ErrorException {
  constructor() {
    super('BAD_REQUEST', 'Order is already paid');
  }
}

export class OrderAlreadyCancelledError extends ErrorException {
  constructor() {
    super('BAD_REQUEST', 'Order is already cancelled');
  }
}

export class OrderNotCancellableError extends ErrorException {
  constructor(reason = 'Order cannot be cancelled after shipment has started') {
    super('INVALID_STATE', reason);
  }
}
