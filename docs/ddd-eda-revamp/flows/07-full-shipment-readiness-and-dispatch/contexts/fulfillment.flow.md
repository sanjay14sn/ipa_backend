# Flow 07 Context Delta: fulfillment

## Action

- `Create`

## Role Of The Context In This Flow

`fulfillment` is the shipment owner in Flow 07.

It owns:
- shipment creation
- verification
- dispatch
- delivery
- cancellation

---

## Business Logic Added By This Flow

- consume `order-management.order-ready-to-ship`
- create one shipment per ready order
- publish `fulfillment.shipment-created`

---

## Events Published And Subscribed In This Flow

### Published
- `fulfillment.shipment-created`

### Subscribed
- `order-management.order-ready-to-ship`

---

## Repository And Read-Port Impact

Required repository interface:
- `IShipmentRepository`

Required read-only port:
- `IOrderShipmentReadFacade`

---

## Application-Service Impact

Required service files:
- `create-shipment.service.ts`
- `verify-shipment.service.ts`
- `ship-shipment.service.ts`
- `deliver-shipment.service.ts`
- `cancel-shipment.service.ts`

Required listener files:
- `order-ready-to-ship.listener.ts`

---

## Persistence Impact

Required persistence file:
- `shipment.model.ts`

Required durable outbox coverage:
- `fulfillment.shipment-created`

---

## Required Source Tree Or File Impact

Key file additions:
- `domain/interfaces/i-shipment.repository.ts`
- `domain/events/shipment-created.event.ts`
- `application/listeners/order-ready-to-ship.listener.ts`
- `controllers/admin-auth.controller.ts`

---

## Out Of Scope In This Flow

- order payment
- stock allocation
- supplier receipts

---

## Acceptance Criteria For This Context In Flow 07

`fulfillment` is correctly specified when:
- shipment ownership is unambiguous
- no partial shipment rule is enforced
