import {
  OrderFulfillmentStatus,
  OrderLifecycleStatus,
  ShipmentStatus,
} from "@shared/enums/domain.enums";

export type OrderCancellationPolicyInput = {
  lifecycleStatus: OrderLifecycleStatus | string;
  fulfillmentStatus: OrderFulfillmentStatus | string;
  shipment?: { status?: ShipmentStatus | string | null } | null;
};

export type OrderCancellationEligibility = {
  canCancel: boolean;
  reason: string | null;
};

const BLOCKED_ORDER_FULFILLMENT_STATUSES = new Set<string>([
  OrderFulfillmentStatus.SHIPPED,
  OrderFulfillmentStatus.DELIVERED,
  OrderFulfillmentStatus.CANCELLED,
]);

const BLOCKED_SHIPMENT_STATUSES = new Set<string>([
  ShipmentStatus.SHIPPED,
  ShipmentStatus.DELIVERED,
  ShipmentStatus.CANCELLED,
]);

export function evaluateOrderCancellationEligibility(
  input: OrderCancellationPolicyInput,
): OrderCancellationEligibility {
  if (input.lifecycleStatus === OrderLifecycleStatus.CANCELLED) {
    return {
      canCancel: false,
      reason: "Order is already cancelled",
    };
  }

  if (BLOCKED_ORDER_FULFILLMENT_STATUSES.has(String(input.fulfillmentStatus))) {
    return {
      canCancel: false,
      reason: "Order cannot be cancelled after shipment has started",
    };
  }

  const shipmentStatus = input.shipment?.status;
  if (
    shipmentStatus != null &&
    BLOCKED_SHIPMENT_STATUSES.has(String(shipmentStatus))
  ) {
    return {
      canCancel: false,
      reason: "Order cannot be cancelled after shipment has started",
    };
  }

  return { canCancel: true, reason: null };
}
