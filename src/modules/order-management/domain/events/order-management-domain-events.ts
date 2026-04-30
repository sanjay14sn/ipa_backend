import { DomainEvent } from '@shared/events/domain-events.enum';

export const orderManagementDomainEvents = [
  DomainEvent.ORDER_MANAGEMENT_ORDER_PAID,
  DomainEvent.ORDER_MANAGEMENT_ORDER_CANCELLED,
  DomainEvent.ORDER_MANAGEMENT_ORDER_READY_TO_SHIP,
];
