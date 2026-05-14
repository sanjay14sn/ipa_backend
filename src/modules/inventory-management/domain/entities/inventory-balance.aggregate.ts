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

  reserve(quantity: number) {
    InventoryBalanceValidator.assertNonNegative(quantity, 'quantity');
    if (this.availableQty() < quantity) {
      return {
        balance: this,
        reservedQty: Math.max(this.availableQty(), 0),
        backorderedQty: quantity - Math.max(this.availableQty(), 0),
      };
    }

    return {
      balance: new InventoryBalanceAggregate({
        ...this.props,
        reservedQty: this.props.reservedQty + quantity,
      }),
      reservedQty: quantity,
      backorderedQty: 0,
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
