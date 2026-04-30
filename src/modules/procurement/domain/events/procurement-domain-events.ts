import { DomainEvent } from '@shared/events/domain-events.enum';

export const procurementDomainEvents = [
  DomainEvent.PROCUREMENT_PURCHASE_RECEIPT_POSTED,
  DomainEvent.PROCUREMENT_REPLENISHMENT_DRAFT_CREATED,
];
