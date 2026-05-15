# Flow 06 Context Delta: order-management

## Action

- `Create`

## Role Of The Context In This Flow

`order-management` is the primary owner of Flow 06.

It owns:
- paid order demand publication
- cancellation demand publication
- application of allocation and backorder outcomes

---

## Business Logic Added By This Flow

- publish `order-management.order-paid`
- publish `order-management.order-cancelled`
- update order state after allocation or backorder outcome

---

## Events Published And Subscribed In This Flow

### Published
- `order-management.order-paid`
- `order-management.order-cancelled`

### Subscribed
- `inventory-management.order-allocated`
- `inventory-management.order-backordered`
- `inventory-management.stock-released`

---

## Repository And Read-Port Impact

Required repository interface:
- `IOrderRepository`

Optional read-only port:
- `IInventoryAvailabilityReadFacade`

---

## Application-Service Impact

Required service files:
- `mark-order-paid.service.ts`
- `cancel-order.service.ts`
- `apply-order-allocation.service.ts`
- `apply-order-backorder.service.ts`
- `apply-stock-release.service.ts`

---

## Persistence Impact

Required order schema extensions:
- allocation fields on `orders`
- reservation-facing quantity fields on `order_items`

Required durable outbox coverage:
- `order-management.order-paid`
- `order-management.order-cancelled`

---

## Required Source Tree Or File Impact

Key file additions:
- `domain/events/order-paid.event.ts`
- `domain/events/order-cancelled.event.ts`
- `application/listeners/order-allocated.listener.ts`
- `application/listeners/order-backordered.listener.ts`
- `application/listeners/stock-released.listener.ts`

---

## Out Of Scope In This Flow

- shipment creation
- dispatch and delivery

---

## Acceptance Criteria For This Context In Flow 06

`order-management` is correctly specified when:
- it owns order demand and state
- it does not own stock truth
