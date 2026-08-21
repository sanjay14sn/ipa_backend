import { ErrorException } from "@shared/errors/error-exception";

export class InventoryItemNotFoundError extends ErrorException {
  constructor() {
    super("NOT_FOUND", "Inventory item not found");
  }
}

export class InventoryAllocationFailedError extends ErrorException {
  constructor(message = "Inventory allocation failed") {
    super("BAD_REQUEST", message);
  }
}

/** A stock-movement ledger draft violates an invariant (writer bug). */
export class InvalidStockMovementError extends ErrorException {
  constructor(message: string) {
    super("BAD_REQUEST", message);
  }
}

/** A stock adjustment violates a reason-type rule (direction, missing details). */
export class InvalidStockAdjustmentError extends ErrorException {
  constructor(message: string) {
    super("BAD_REQUEST", message);
  }
}

/** The movement-history date range is missing, inverted, or too wide. */
export class InvalidStockMovementRangeError extends ErrorException {
  constructor(message: string) {
    super("BAD_REQUEST", message);
  }
}

/** A catalog delete was blocked by RESTRICT FKs on transactional history. */
export class InventoryItemHistoryReferencedError extends ErrorException {
  constructor() {
    super(
      "CONFLICT",
      "This item has order, stock or procurement history and cannot be deleted. Mark it inactive instead.",
    );
  }
}
