# Flow 08 Context Delta: procurement

## Action

- `Update`

## Role Of The Context In This Flow

`procurement` is the replenishment draft owner in Flow 08.

It creates:
- draft purchase orders from inventory monitoring signals

---

## Business Logic Added Or Changed By This Flow

- consume low-stock events
- load replenishment inputs through a read-only inventory port
- create draft purchase orders for admin review
- publish `procurement.replenishment-draft-created`

---

## Events Published And Subscribed In This Flow

### Published
- `procurement.replenishment-draft-created`

### Subscribed
- `inventory-management.stock-below-reorder-point-detected`

---

## Repository And Read-Port Impact

Required repository interface:
- `IPurchaseOrderRepository`

Required read-only port:
- `IInventoryReplenishmentReadFacade`

---

## Application-Service Impact

Required service files:
- `create-replenishment-draft.service.ts`

Required listener files:
- `stock-below-reorder-point-detected.listener.ts`

---

## Persistence Impact

No new dedicated replenishment table is required.

Draft replenishment records use procurement-owned draft purchase orders.

---

## Required Source Tree Or File Impact

Key file additions:
- `domain/events/replenishment-draft-created.event.ts`
- `application/services/create-replenishment-draft.service.ts`

---

## Out Of Scope In This Flow

- auto-confirming purchase orders
- supplier receipt posting

---

## Acceptance Criteria For This Context In Flow 08

`procurement` is correctly specified when:
- replenishment draft ownership is unambiguous
- auto-confirmation is explicitly excluded
