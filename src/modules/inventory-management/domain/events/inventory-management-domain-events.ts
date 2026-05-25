import { DomainEvent } from "@shared/events/domain-events.enum";

export const inventoryManagementDomainEvents = [
  DomainEvent.INVENTORY_MANAGEMENT_ORDER_ALLOCATED,
  DomainEvent.INVENTORY_MANAGEMENT_ORDER_BACKORDERED,
  DomainEvent.INVENTORY_MANAGEMENT_STOCK_RELEASED,
  DomainEvent.INVENTORY_MANAGEMENT_STOCK_RECEIVED,
  DomainEvent.INVENTORY_MANAGEMENT_STOCK_BELOW_REORDER_POINT_DETECTED,
];
