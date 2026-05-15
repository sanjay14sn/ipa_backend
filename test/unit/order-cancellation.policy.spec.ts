import {
  OrderFulfillmentStatus,
  OrderLifecycleStatus,
  ShipmentStatus,
} from '@shared/enums/domain.enums';
import { evaluateOrderCancellationEligibility } from '@order-management/domain/policies/order-cancellation.policy';

describe('evaluateOrderCancellationEligibility', () => {
  const allowedCases: Array<[
    string,
    {
      lifecycleStatus?: OrderLifecycleStatus;
      fulfillmentStatus: OrderFulfillmentStatus;
      shipment?: { status: ShipmentStatus } | null;
    },
  ]> = [
    [
      'pending payment',
      { fulfillmentStatus: OrderFulfillmentStatus.PENDING_ALLOCATION },
    ],
    [
      'processing',
      { fulfillmentStatus: OrderFulfillmentStatus.PENDING_ALLOCATION },
    ],
    ['backordered', { fulfillmentStatus: OrderFulfillmentStatus.BACKORDERED }],
    [
      'allocated',
      { fulfillmentStatus: OrderFulfillmentStatus.PENDING_ALLOCATION },
    ],
    [
      'ready to ship',
      { fulfillmentStatus: OrderFulfillmentStatus.READY_TO_SHIP },
    ],
    [
      'verified shipment',
      {
        fulfillmentStatus: OrderFulfillmentStatus.READY_TO_SHIP,
        shipment: { status: ShipmentStatus.VERIFIED },
      },
    ],
  ];

  it.each(allowedCases)('allows %s orders', (_name, input) => {
    expect(
      evaluateOrderCancellationEligibility({
        lifecycleStatus: input.lifecycleStatus ?? OrderLifecycleStatus.ACTIVE,
        fulfillmentStatus: input.fulfillmentStatus,
        shipment: input.shipment ?? null,
      }),
    ).toEqual({ canCancel: true, reason: null });
  });

  const blockedCases: Array<[
    string,
    {
      lifecycleStatus?: OrderLifecycleStatus;
      fulfillmentStatus: OrderFulfillmentStatus;
      shipment?: { status: ShipmentStatus } | null;
    },
  ]> = [
    [
      'order cancelled',
      {
        lifecycleStatus: OrderLifecycleStatus.CANCELLED,
        fulfillmentStatus: OrderFulfillmentStatus.PENDING_ALLOCATION,
      },
    ],
    [
      'fulfillment shipped',
      { fulfillmentStatus: OrderFulfillmentStatus.SHIPPED },
    ],
    [
      'fulfillment delivered',
      { fulfillmentStatus: OrderFulfillmentStatus.DELIVERED },
    ],
    [
      'shipment shipped',
      {
        fulfillmentStatus: OrderFulfillmentStatus.READY_TO_SHIP,
        shipment: { status: ShipmentStatus.SHIPPED },
      },
    ],
    [
      'shipment delivered',
      {
        fulfillmentStatus: OrderFulfillmentStatus.READY_TO_SHIP,
        shipment: { status: ShipmentStatus.DELIVERED },
      },
    ],
    [
      'shipment cancelled',
      {
        fulfillmentStatus: OrderFulfillmentStatus.READY_TO_SHIP,
        shipment: { status: ShipmentStatus.CANCELLED },
      },
    ],
  ];

  it.each(blockedCases)('blocks %s orders', (_name, input) => {
    const result = evaluateOrderCancellationEligibility({
      lifecycleStatus: input.lifecycleStatus ?? OrderLifecycleStatus.ACTIVE,
      fulfillmentStatus: input.fulfillmentStatus,
      shipment: input.shipment ?? null,
    });

    expect(result.canCancel).toBe(false);
    expect(result.reason).toEqual(expect.any(String));
  });
});
