import { OrderManagementOrderPaidEvent } from "@shared/events/domain-events.classes";
import type { OrderAggregate } from "../../domain/entities/order.aggregate";

/**
 * Builds the ORDER_MANAGEMENT_ORDER_PAID payload from an order aggregate and
 * its resolved warehouse location. Shared by MarkOrderPaidService (first
 * publish and already-PAID re-publish) and RefreshOrderAllocationService's
 * PENDING_ALLOCATION re-drive, so every publisher emits the exact same shape.
 */
export function buildOrderPaidEvent(
  order: OrderAggregate,
  locationId: number,
): OrderManagementOrderPaidEvent {
  const props = order.toProps();
  return new OrderManagementOrderPaidEvent(
    props.id!,
    props.franchiseId,
    props.franchiseeId,
    props.lines.map((line) => ({
      orderItemId: line.id!,
      inventoryItemId: line.inventoryItemId,
      orderedQty: line.quantity,
      reservedQty: line.reservedQty,
      backorderedQty: line.backorderedQty,
    })),
    locationId,
  );
}
