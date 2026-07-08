import { PurchaseOrderAggregate } from '@procurement/domain/entities/purchase-order.aggregate';
import { PurchaseOrderStatus } from '@shared/enums/domain.enums';

function makeOrder(status: PurchaseOrderStatus) {
  return new PurchaseOrderAggregate({
    id: 10,
    supplierId: 1,
    referenceNo: 'PO-10',
    status,
    totalCost: 100,
    locationId: 1,
    lines: [
      { inventoryItemId: 5, orderedQty: 10, receivedQty: 0, unitCost: 10 },
    ],
  });
}

describe('PurchaseOrderAggregate.confirm (F26)', () => {
  it('DRAFT -> CONFIRMED', () => {
    const confirmed = makeOrder(PurchaseOrderStatus.DRAFT).confirm();
    expect(confirmed.toProps().status).toBe(PurchaseOrderStatus.CONFIRMED);
    // returns a new instance carrying the rest of the props
    expect(confirmed.toProps().id).toBe(10);
    expect(confirmed.toProps().lines).toHaveLength(1);
  });

  it.each([
    PurchaseOrderStatus.CONFIRMED,
    PurchaseOrderStatus.PARTIALLY_RECEIVED,
    PurchaseOrderStatus.RECEIVED,
    PurchaseOrderStatus.CANCELLED,
  ])('%s -> confirm throws INVALID_STATE', (status) => {
    expect(() => makeOrder(status).confirm()).toThrow(
      'Only draft purchase orders can be confirmed',
    );
  });
});

describe('PurchaseOrderAggregate.cancel (F26)', () => {
  it.each([PurchaseOrderStatus.DRAFT, PurchaseOrderStatus.CONFIRMED])(
    '%s -> CANCELLED',
    (status) => {
      const cancelled = makeOrder(status).cancel();
      expect(cancelled.toProps().status).toBe(PurchaseOrderStatus.CANCELLED);
    },
  );

  it.each([
    PurchaseOrderStatus.PARTIALLY_RECEIVED,
    PurchaseOrderStatus.RECEIVED,
  ])('%s -> cancel throws (goods already booked)', (status) => {
    expect(() => makeOrder(status).cancel()).toThrow(
      /received goods cannot be cancelled/,
    );
  });

  it('CANCELLED -> cancel throws (already cancelled)', () => {
    expect(() => makeOrder(PurchaseOrderStatus.CANCELLED).cancel()).toThrow(
      'Purchase order is already cancelled',
    );
  });
});

describe('confirm unlocks receipts (regression on the existing receipt gate)', () => {
  it('a confirmed draft accepts a receipt where the draft did not', () => {
    const draft = makeOrder(PurchaseOrderStatus.DRAFT);
    expect(() => draft.assertCanAcceptReceipt()).toThrow(
      'Only confirmed purchase orders can accept receipts',
    );
    expect(() => draft.confirm().assertCanAcceptReceipt()).not.toThrow();
  });
});
