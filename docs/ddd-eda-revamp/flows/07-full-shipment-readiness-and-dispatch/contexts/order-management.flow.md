# Flow 07 Context Delta: order-management

## Action

- `Update`

## Role Of The Context In This Flow

`order-management` owns the ready-to-ship transition in Flow 07.

---

## Business Logic Added Or Changed By This Flow

- transition fully allocated orders to `ready-to-ship`
- publish `order-management.order-ready-to-ship`

---

## Events Published And Subscribed In This Flow

### Published
- `order-management.order-ready-to-ship`

### Subscribed
- none required

---

## Repository And Read-Port Impact

Required repository interface:
- `IOrderRepository`

---

## Application-Service Impact

Required service files:
- `mark-order-ready-to-ship.service.ts`

---

## Persistence Impact

Required order field usage:
- `ready_to_ship_at`
- `fulfillment_status`

---

## Required Source Tree Or File Impact

Key file additions:
- `domain/events/order-ready-to-ship.event.ts`
- `application/services/mark-order-ready-to-ship.service.ts`

---

## Out Of Scope In This Flow

- shipment creation logic
- dispatch and delivery logic

---

## Acceptance Criteria For This Context In Flow 07

`order-management` is correctly specified when:
- it owns readiness truth
- it does not own shipment truth
