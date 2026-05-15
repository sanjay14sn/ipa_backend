# Flow 06 Context Delta: inventory-management

## Action

- `Update`

## Role Of The Context In This Flow

`inventory-management` is the allocation owner in Flow 06.

It owns:
- reservation attempt
- allocated outcome
- backordered outcome
- stock release after cancellation

---

## Business Logic Added Or Changed By This Flow

- consume paid order demand
- reserve stock where possible
- emit allocated or backordered outcomes
- release reserved stock after cancellation

---

## Events Published And Subscribed In This Flow

### Published
- `inventory-management.order-allocated`
- `inventory-management.order-backordered`
- `inventory-management.stock-released`

### Subscribed
- `order-management.order-paid`
- `order-management.order-cancelled`

---

## Repository And Read-Port Impact

Required repository interfaces:
- `IInventoryBalanceRepository`
- `IInventoryReservationRepository`

---

## Application-Service Impact

Required service files:
- `allocate-paid-order.service.ts`
- `release-cancelled-order.service.ts`

Required listener files:
- `order-paid.listener.ts`
- `order-cancelled.listener.ts`

---

## Persistence Impact

Required persistence additions:
- `inventory_reservations`
- allocation-related stock movement reasons

---

## Required Source Tree Or File Impact

Key file additions:
- `domain/interfaces/i-inventory-reservation.repository.ts`
- `domain/events/order-allocated.event.ts`
- `domain/events/order-backordered.event.ts`
- `domain/events/stock-released.event.ts`

---

## Out Of Scope In This Flow

- shipment creation
- procurement receipts
- cycle counts

---

## Acceptance Criteria For This Context In Flow 06

`inventory-management` is correctly specified when:
- allocation and backorder outcomes are inventory-owned
- release after cancellation is explicit and idempotent
