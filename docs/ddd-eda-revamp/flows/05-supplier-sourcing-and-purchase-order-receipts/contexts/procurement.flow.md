# Flow 05 Context Delta: procurement

## Action

- `Create`

## Role Of The Context In This Flow

`procurement` is the primary owner of Flow 05.

It owns:
- supplier records
- sourcing terms
- purchase orders
- purchase receipts

---

## Business Logic Added By This Flow

- create and update suppliers
- create and confirm purchase orders
- post purchase receipts
- publish receipt-posted events

---

## Events Published And Subscribed In This Flow

### Published
- `procurement.purchase-receipt-posted`

### Subscribed
- none required

---

## Repository And Read-Port Impact

Required repository interfaces:
- `ISupplierRepository`
- `IPurchaseOrderRepository`

Required read-only port:
- `IInventoryItemReadFacade`

---

## Application-Service Impact

Required service files:
- `create-supplier.service.ts`
- `manage-supplier-item-terms.service.ts`
- `create-purchase-order.service.ts`
- `confirm-purchase-order.service.ts`
- `post-purchase-receipt.service.ts`

---

## Persistence Impact

Required persistence files:
- `supplier.model.ts`
- `supplier-item-term.model.ts`
- `purchase-order.model.ts`
- `purchase-order-line.model.ts`
- `purchase-receipt.model.ts`
- `purchase-receipt-line.model.ts`

Required durable outbox coverage:
- `procurement.purchase-receipt-posted`

---

## Required Source Tree Or File Impact

Key file additions:
- `domain/interfaces/i-supplier.repository.ts`
- `domain/interfaces/i-purchase-order.repository.ts`
- `domain/events/purchase-receipt-posted.event.ts`
- `application/services/post-purchase-receipt.service.ts`
- `controllers/admin-auth.controller.ts`

---

## Out Of Scope In This Flow

- replenishment draft generation
- order demand
- shipment readiness

---

## Acceptance Criteria For This Context In Flow 05

`procurement` is correctly specified when:
- supplier and receipt ownership are unambiguous
- inventory stock-in happens only through the documented event handoff
