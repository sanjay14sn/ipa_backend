# Flow 07 Events: Full Shipment Readiness and Dispatch

## Purpose

This document locks the readiness and shipment events required by Flow 07.

---

## Required Event Inventory

Flow 07 requires:

1. `order-management.order-ready-to-ship`
2. `fulfillment.shipment-created`

---

## Event Ownership

Owned by `order-management`:
- `order-management.order-ready-to-ship`

Owned by `fulfillment`:
- `fulfillment.shipment-created`

---

## Event Publication Rules

- readiness events are published only after order state is persisted
- shipment-created events are published only after shipment persistence succeeds
- fulfillment must not create shipments from partially allocated raw order state

---

## Event Contract: `order-management.order-ready-to-ship`

### Meaning
The order is fully allocated and is now eligible for shipment creation.

### Minimum payload
- `eventId`
- `correlationId`
- `occurredAt`
- `orderId`
- `franchiseId`
- `readyToShipAt`

---

## Event Contract: `fulfillment.shipment-created`

### Meaning
The shipment record for the ready order was successfully created.

### Minimum payload
- `eventId`
- `correlationId`
- `occurredAt`
- `shipmentId`
- `orderId`
- `franchiseId`

---

## Optional Event Ideas For Later Flows

- `fulfillment.shipment-dispatched`
- `fulfillment.shipment-delivered`

These are not required for Flow 07 implementation readiness.

---

## Idempotency Rules

- repeated `order-ready-to-ship` delivery must not create duplicate shipments
- repeated `shipment-created` delivery must not create duplicate shipment notifications
