import { ErrorException } from '@shared/errors/error-exception';

export class ShipmentValidator {
  static assertOrderId(orderId: number) {
    if (!orderId) {
      throw new ErrorException('BAD_REQUEST', 'Shipment orderId is required');
    }
  }
}
