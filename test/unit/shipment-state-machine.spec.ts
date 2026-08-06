import { ShipmentAggregate } from '../../src/modules/fulfillment/domain/entities/shipment.aggregate';
import { ShipmentStatus } from '../../src/shared-kernel/enums/domain.enums';

/**
 * verify() had no guard at all, and ship()/deliver() only blocked their own
 * status — so CANCELLED -> SHIPPED and CANCELLED -> DELIVERED were both legal.
 * Delivery decrements inventory, and a cancelled shipment has already released
 * its stock, so the illegal transition double-counted real stock.
 */
function make(status: ShipmentStatus) {
  return new ShipmentAggregate({
    id: 1,
    orderId: 10,
    franchiseId: 'FR1',
    franchiseeId: 2,
    status,
    trackingNumber: null,
    carrier: null,
    verifiedBy: null,
    verifiedAt: null,
    shippedBy: null,
    shippedAt: null,
    deliveredAt: null,
    cancelledAt: null,
    dcPdfPath: null,
  } as any);
}

describe('ShipmentAggregate terminal-state guards', () => {
  it.each([
    ['verify', (s: ShipmentAggregate) => s.verify('admin')],
    ['ship', (s: ShipmentAggregate) => s.ship('admin')],
    ['deliver', (s: ShipmentAggregate) => s.deliver()],
  ])('refuses to %s a cancelled shipment', (_name, act) => {
    expect(() => act(make(ShipmentStatus.CANCELLED))).toThrow(/cancelled/i);
  });

  it.each([
    ['verify', (s: ShipmentAggregate) => s.verify('admin')],
    ['ship', (s: ShipmentAggregate) => s.ship('admin')],
  ])('refuses to %s a delivered shipment', (_name, act) => {
    expect(() => act(make(ShipmentStatus.DELIVERED))).toThrow(/delivered/i);
  });

  it('still allows the legitimate VERIFIED -> SHIPPED -> DELIVERED path', () => {
    const verified = make(ShipmentStatus.VERIFIED);
    const shipped = verified.ship('admin', 'TRK1', 'BlueDart');
    expect(shipped.toProps().status).toBe(ShipmentStatus.SHIPPED);

    const delivered = shipped.deliver();
    expect(delivered.toProps().status).toBe(ShipmentStatus.DELIVERED);
  });

  it('still refuses to cancel once shipping has started', () => {
    expect(() => make(ShipmentStatus.SHIPPED).cancel()).toThrow(
      /cannot be cancelled/i,
    );
  });
});
