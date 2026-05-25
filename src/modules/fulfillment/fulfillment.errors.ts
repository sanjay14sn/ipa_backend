import { ErrorException } from "@shared/errors/error-exception";

export class ShipmentNotFoundError extends ErrorException {
  constructor() {
    super("NOT_FOUND", "Shipment not found");
  }
}

export class ShipmentAlreadyExistsForOrderError extends ErrorException {
  constructor() {
    super("BAD_REQUEST", "Shipment already exists for this order");
  }
}

export class OrderNotFoundError extends ErrorException {
  constructor() {
    super("NOT_FOUND", "Order not found");
  }
}
