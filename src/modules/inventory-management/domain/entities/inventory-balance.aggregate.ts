import { ErrorException } from '@shared/errors/error-exception';
import { InventoryBalanceValidator } from '../validators/inventory-balance.validator';

export type InventoryBalanceProps = {
  id?: number;
  inventoryItemId: number;
  locationId: number;
  onHandQty: number;
  reservedQty: number;
  onOrderQty: number;
  weightedAverageCost: number;
};

export class InventoryBalanceAggregate {
  constructor(private readonly props: InventoryBalanceProps) {}

  static create(props: Omit<InventoryBalanceProps, 'id'>) {
    InventoryBalanceValidator.assertNonNegative(props.onHandQty, 'onHandQty');
    InventoryBalanceValidator.assertNonNegative(
      props.reservedQty,
      'reservedQty',
    );
    InventoryBalanceValidator.assertNonNegative(props.onOrderQty, 'onOrderQty');
    return new InventoryBalanceAggregate(props);
  }

  availableQty() {
    return Math.max(0, this.props.onHandQty);
  }

  allocateForPaidOrder(orderedQty: number): {
    balance: InventoryBalanceAggregate;
    shelfCommittedQty: number;
    shortQty: number;
  } {
    InventoryBalanceValidator.assertNonNegative(orderedQty, 'orderedQty');
    if (orderedQty === 0) {
      throw new ErrorException(
        'BAD_REQUEST',
        'orderedQty must be positive',
      );
    }
    const available = Math.max(0, this.props.onHandQty);
    const shelfCommittedQty = Math.min(orderedQty, available);
    const shortQty = orderedQty - shelfCommittedQty;
    const balance = new InventoryBalanceAggregate({
      ...this.props,
      onOrderQty: this.props.onOrderQty + orderedQty,
    });
    return { balance, shelfCommittedQty, shortQty };
  }

  reduceOnOrderBy(qty: number): InventoryBalanceAggregate {
    InventoryBalanceValidator.assertNonNegative(qty, 'qty');
    return new InventoryBalanceAggregate({
      ...this.props,
      onOrderQty: Math.max(0, this.props.onOrderQty - qty),
    });
  }

  reserve(quantity: number) {
    InventoryBalanceValidator.assertNonNegative(quantity, 'quantity');
    if (quantity === 0) {
      return { balance: this, reservedQty: 0, backorderedQty: 0 };
    }

    const { balance, shelfCommittedQty, shortQty } =
      this.allocateForPaidOrder(quantity);
    return {
      balance,
      reservedQty: shelfCommittedQty,
      backorderedQty: shortQty,
    };
  }

  reserveFromAvailable(units: number): {
    balance: InventoryBalanceAggregate;
    reservedDelta: number;
  } {
    InventoryBalanceValidator.assertNonNegative(units, 'units');
    const availableFree = Math.max(0, this.availableQty());
    const reservedDelta = Math.min(units, availableFree);
    if (reservedDelta === 0) {
      return { balance: this, reservedDelta: 0 };
    }
    return {
      balance: this,
      reservedDelta,
    };
  }

  release(quantity: number) {
    InventoryBalanceValidator.assertNonNegative(quantity, 'quantity');
    return this;
  }

  fulfill(quantity: number) {
    InventoryBalanceValidator.assertNonNegative(quantity, 'quantity');
    return new InventoryBalanceAggregate({
      ...this.props,
      onHandQty: Math.max(this.props.onHandQty - quantity, 0),
    });
  }

  receive(quantity: number, unitCost: number) {
    InventoryBalanceValidator.assertNonNegative(quantity, 'quantity');
    const currentInventoryCost = this.props.onHandQty * this.props.weightedAverageCost;
    const incomingInventoryCost = quantity * unitCost;
    const nextOnHand = this.props.onHandQty + quantity;
    const nextWeightedAverageCost =
      nextOnHand === 0
        ? 0
        : (currentInventoryCost + incomingInventoryCost) / nextOnHand;

    return new InventoryBalanceAggregate({
      ...this.props,
      onHandQty: nextOnHand,
      onOrderQty: Math.max(this.props.onOrderQty - quantity, 0),
      weightedAverageCost: Number(nextWeightedAverageCost.toFixed(2)),
    });
  }

  /**
   * Apply a manual stock adjustment (positive or negative).
   *
   * - `deltaQty > 0` with `unitCost` defined: blends the supplied cost into
   *   the weighted average like `receive()` does.
   * - `deltaQty > 0` with `unitCost` undefined: pure quantity add; WAC unchanged.
   * - `deltaQty < 0`: reduces `onHandQty`; throws BAD_REQUEST if the result
   *   would be negative.
   * - `deltaQty === 0`: throws BAD_REQUEST.
   *
   * Never touches `onOrderQty` or `reservedQty` — those are owned by the
   * procurement / order-allocation flows.
   */
  adjust(deltaQty: number, unitCost?: number): InventoryBalanceAggregate {
    if (deltaQty === 0) {
      throw new ErrorException('BAD_REQUEST', 'deltaQty must be non-zero');
    }
    if (deltaQty > 0) {
      const nextOnHand = this.props.onHandQty + deltaQty;
      if (unitCost !== undefined) {
        InventoryBalanceValidator.assertNonNegative(unitCost, 'unitCost');
        const currentInventoryCost =
          this.props.onHandQty * this.props.weightedAverageCost;
        const incomingInventoryCost = deltaQty * unitCost;
        const nextWeightedAverageCost =
          nextOnHand === 0
            ? 0
            : (currentInventoryCost + incomingInventoryCost) / nextOnHand;
        return new InventoryBalanceAggregate({
          ...this.props,
          onHandQty: nextOnHand,
          weightedAverageCost: Number(nextWeightedAverageCost.toFixed(2)),
        });
      }
      return new InventoryBalanceAggregate({
        ...this.props,
        onHandQty: nextOnHand,
      });
    }
    // deltaQty < 0
    const nextOnHand = this.props.onHandQty + deltaQty;
    if (nextOnHand < 0) {
      throw new ErrorException(
        'BAD_REQUEST',
        'Adjustment would push onHandQty below zero',
      );
    }
    return new InventoryBalanceAggregate({
      ...this.props,
      onHandQty: nextOnHand,
    });
  }

  toProps(): InventoryBalanceProps {
    return { ...this.props };
  }
}
