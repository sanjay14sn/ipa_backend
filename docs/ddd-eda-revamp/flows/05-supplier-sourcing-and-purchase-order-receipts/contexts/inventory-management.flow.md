# Flow 05 Context Delta: inventory-management

## Action

- `Update`

## Role Of The Context In This Flow

`inventory-management` is the stock-truth consumer in Flow 05.

It applies:
- stock increases
- weighted average cost updates
- post-receipt inventory health checks

---

## Business Logic Added Or Changed By This Flow

- consume `procurement.purchase-receipt-posted`
- apply stock-in to the relevant item-location balance
- recalculate weighted average cost

---

## Events Published And Subscribed In This Flow

### Published
- `inventory-management.stock-received`

### Subscribed
- `procurement.purchase-receipt-posted`

---

## Repository And Read-Port Impact

Required repository interface:
- `IInventoryBalanceRepository`

No procurement write repository is exposed back to inventory.

---

## Application-Service Impact

Required service files:
- `apply-procurement-receipt.service.ts`

Required listener files:
- `purchase-receipt-posted.listener.ts`

---

## Persistence Impact

Existing inventory balance and stock movement persistence is extended to support receipt application.

---

## Required Source Tree Or File Impact

Key file additions:
- `application/listeners/purchase-receipt-posted.listener.ts`
- `application/services/apply-procurement-receipt.service.ts`

---

## Out Of Scope In This Flow

- order reservation
- order backorder decisions
- cycle counts

---

## Acceptance Criteria For This Context In Flow 05

`inventory-management` is correctly specified when:
- stock-in is applied only through the receipt-posted event
- idempotent receipt handling is explicit
