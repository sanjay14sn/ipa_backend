# Flow 06 Checklist: Paid Order Demand and Stock Allocation

## Purpose

This checklist is the readiness gate for Flow 06.

---

## Flow Summary

### Flow name
- `06-paid-order-demand-and-stock-allocation`

### Participating contexts
- `order-management`
- `inventory-management`
- `communications`

### Main business outcome
- paid order demand produces either full allocation or backorder state

---

## Required Documents For This Flow

### Flow package files
- `README.md`
- `events.md`
- `repositories.md`
- `schema.md`
- `checklist.md`
- `contexts/order-management.flow.md`
- `contexts/inventory-management.flow.md`
- `contexts/communications.flow.md`

### Canonical context files
- `contexts/order-management.context.md`
- `contexts/inventory-management.context.md`
- `contexts/communications.context.md`

---

## Architectural Decisions That Must Be Locked

- `order-management` owns order demand and state
- `inventory-management` owns reservation and stock truth
- availability reads may be synchronous
- reservation and release remain event-driven
- full shipment readiness is not part of this flow

---

## Business Logic Checklist

- [ ] paid order demand publication is explicit
- [ ] allocated outcome is explicit
- [ ] backordered outcome is explicit
- [ ] cancellation release is explicit
- [ ] communications remains side-effect only

---

## Repository And Read-Contract Checklist

- [ ] `IOrderRepository` is explicit
- [ ] `IInventoryAvailabilityReadFacade` is explicit if used
- [ ] no cross-context reservation write API exists

---

## Schema Checklist

- [ ] `orders` allocation-facing fields are explicit
- [ ] `order_items` reservation-facing fields are explicit
- [ ] `inventory_reservations` is explicit
- [ ] `stock_movements` reason coverage is explicit
- [ ] `outbox_events` coverage is explicit

---

## Event Contract Checklist

- [ ] `order-management.order-paid` payload is explicit
- [ ] `order-management.order-cancelled` payload is explicit
- [ ] `inventory-management.order-allocated` payload is explicit
- [ ] `inventory-management.order-backordered` payload is explicit
- [ ] `inventory-management.stock-released` payload is explicit

---

## Tests Required Before Flow 06 Can Be Considered Complete

- [ ] paid order demand is emitted only after order persistence succeeds
- [ ] reservation replay does not allocate twice
- [ ] backorder replay does not double-update order state
- [ ] cancellation release is idempotent

---

## Review Gate

Flow 06 may proceed only when:
- [ ] the full package exists
- [ ] canonical context docs are aligned
- [ ] event names match across docs
- [ ] repository contracts match across docs
- [ ] schema ownership matches across docs
