# Flow 07 Checklist: Full Shipment Readiness and Dispatch

## Purpose

This checklist is the readiness gate for Flow 07.

---

## Flow Summary

### Flow name
- `07-full-shipment-readiness-and-dispatch`

### Participating contexts
- `order-management`
- `fulfillment`
- `inventory-management`
- `communications`

### Main business outcome
- fully allocated orders become ready to ship and then create one shipment

---

## Required Documents For This Flow

### Flow package files
- `README.md`
- `events.md`
- `repositories.md`
- `schema.md`
- `checklist.md`
- `contexts/order-management.flow.md`
- `contexts/fulfillment.flow.md`
- `contexts/inventory-management.flow.md`
- `contexts/communications.flow.md`

### Canonical context files
- `contexts/order-management.context.md`
- `contexts/fulfillment.context.md`
- `contexts/inventory-management.context.md`
- `contexts/communications.context.md`

---

## Architectural Decisions That Must Be Locked

- `order-management` owns ready-to-ship truth
- `fulfillment` owns shipment truth
- no partial shipments
- inventory is upstream only

---

## Business Logic Checklist

- [ ] ready-to-ship transition is explicit
- [ ] shipment creation is blocked for partially allocated orders
- [ ] one shipment per order is explicit
- [ ] fulfillment lifecycle ownership is explicit

---

## Repository And Read-Contract Checklist

- [ ] `IOrderRepository` supports readiness update
- [ ] `IShipmentRepository` is explicit
- [ ] `IOrderShipmentReadFacade` is explicit if used

---

## Schema Checklist

- [ ] order readiness fields are explicit
- [ ] `shipments` ownership is explicit
- [ ] `outbox_events` coverage is explicit

---

## Event Contract Checklist

- [ ] `order-management.order-ready-to-ship` payload is explicit
- [ ] `fulfillment.shipment-created` payload is explicit
- [ ] duplicate shipment prevention is explicit

---

## Tests Required Before Flow 07 Can Be Considered Complete

- [ ] partially allocated orders cannot emit ready-to-ship
- [ ] duplicate ready-to-ship replay cannot create duplicate shipment rows
- [ ] shipment lifecycle transitions are valid

---

## Review Gate

Flow 07 may proceed only when:
- [ ] the full package exists
- [ ] canonical context docs are aligned
- [ ] event names match across docs
- [ ] repository contracts match across docs
- [ ] schema ownership matches across docs
