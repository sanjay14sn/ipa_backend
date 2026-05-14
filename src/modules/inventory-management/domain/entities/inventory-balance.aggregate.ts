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
    return this.props.onHandQty - this.props.reservedQty;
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
    const free = Math.max(0, this.props.onHandQty - this.props.reservedQty);
    const shelfCommittedQty = Math.min(orderedQty, free);
    const shortQty = orderedQty - shelfCommittedQty;
    const balance = new InventoryBalanceAggregate({
      ...this.props,
      reservedQty: this.props.reservedQty + shelfCommittedQty,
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
      balance: new InventoryBalanceAggregate({
        ...this.props,
        reservedQty: this.props.reservedQty + reservedDelta,
      }),
      reservedDelta,
    };
  }

  release(quantity: number) {
    InventoryBalanceValidator.assertNonNegative(quantity, 'quantity');
    return new InventoryBalanceAggregate({
      ...this.props,
      reservedQty: Math.max(this.props.reservedQty - quantity, 0),
    });
  }

  fulfill(quantity: number) {
    InventoryBalanceValidator.assertNonNegative(quantity, 'quantity');
    return new InventoryBalanceAggregate({
      ...this.props,
      onHandQty: Math.max(this.props.onHandQty - quantity, 0),
      reservedQty: Math.max(this.props.reservedQty - quantity, 0),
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

  toProps(): InventoryBalanceProps {
    return { ...this.props };
  }
}
