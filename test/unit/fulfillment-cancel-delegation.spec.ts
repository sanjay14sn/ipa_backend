import { FulfillmentAdminAuthController } from '../../src/modules/fulfillment/controllers/admin-auth.controller';
import { ShipmentNotFoundError } from '../../src/modules/fulfillment/fulfillment.errors';

function makeDeps(hasShipment = true) {
  const shipments = {
    findAggregateByOrderId: jest
      .fn()
      .mockResolvedValue(hasShipment ? { toProps: () => ({ id: 3 }) } : null),
  };
  const orderQueries = {
    assertAdminCanAccessOrder: jest.fn().mockResolvedValue(undefined),
  };
  const cancelOrder = {
    execute: jest.fn().mockResolvedValue({ cancelled: true }),
  };
  const cancelShipment = { execute: jest.fn() };
  const controller = new FulfillmentAdminAuthController(
    shipments as any,
    {} as any, // listShipments
    {} as any, // verifyShipment
    {} as any, // shipShipment
    {} as any, // deliverShipment
    cancelShipment as any,
    {} as any, // challans
    orderQueries as any,
    cancelOrder as any,
  );
  return { shipments, orderQueries, cancelOrder, cancelShipment, controller };
}

const admin = { sub: 77 } as any;

describe('Fulfillment POST order/:orderId/cancel delegation (F25)', () => {
  it('delegates to CancelOrderService with the explicit refund flag', async () => {
    const d = makeDeps();

    await d.controller.cancel(42, admin, { refund: false });

    expect(d.orderQueries.assertAdminCanAccessOrder).toHaveBeenCalledWith(
      42,
      admin,
    );
    expect(d.cancelOrder.execute).toHaveBeenCalledWith(42, 77, admin, {
      refund: false,
    });
    // The refundless shipment-path cancel is no longer invoked directly —
    // the shipment is cancelled by the ORDER_CANCELLED listener chain.
    expect(d.cancelShipment.execute).not.toHaveBeenCalled();
  });

  it('no body: passes refund undefined so CancelOrderService applies the PAID default', async () => {
    const d = makeDeps();

    await d.controller.cancel(42, admin, undefined);

    expect(d.cancelOrder.execute).toHaveBeenCalledWith(42, 77, admin, {
      refund: undefined,
    });
  });

  it('still 404s when the order has no shipment (fulfillment surface contract)', async () => {
    const d = makeDeps(false);

    await expect(d.controller.cancel(42, admin, undefined)).rejects.toBeInstanceOf(
      ShipmentNotFoundError,
    );
    expect(d.cancelOrder.execute).not.toHaveBeenCalled();
  });
});
