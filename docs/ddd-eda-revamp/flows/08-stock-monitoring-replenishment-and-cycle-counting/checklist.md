# Flow 08 Checklist: Stock Monitoring, Replenishment, and Cycle Counting

## Purpose

This checklist is the readiness gate for Flow 08.

---

## Flow Summary

### Flow name
- `08-stock-monitoring-replenishment-and-cycle-counting`

### Participating contexts
- `inventory-management`
- `procurement`
- `communications`

### Main business outcome
- stock health is monitored by inventory and replenishment drafts are created by procurement

---

## Required Documents For This Flow

### Flow package files
- `README.md`
- `events.md`
- `repositories.md`
- `schema.md`
- `checklist.md`
- `contexts/inventory-management.flow.md`
- `contexts/procurement.flow.md`
- `contexts/communications.flow.md`

### Canonical context files
- `contexts/inventory-management.context.md`
- `contexts/procurement.context.md`
- `contexts/communications.context.md`

---

## Architectural Decisions That Must Be Locked

- monitoring and cycle count truth are inventory-owned
- replenishment drafts are procurement-owned
- replenishment stops at draft state
- communications remains side-effect only

---

## Business Logic Checklist

- [ ] low-stock detection is explicit
- [ ] replenishment input preparation is explicit
- [ ] draft purchase order creation is explicit
- [ ] cycle count variance approval is explicit
- [ ] stale stock monitoring is explicit

---

## Repository And Read-Contract Checklist

- [ ] `IInventoryMonitoringRepository` is explicit
- [ ] `ICycleCountSessionRepository` is explicit
- [ ] `IInventoryReplenishmentReadFacade` is explicit
- [ ] procurement uses its own purchase order repository for draft creation

---

## Schema Checklist

- [ ] inventory reorder fields are explicit
- [ ] `cycle_count_sessions`
- [ ] `cycle_count_lines`
- [ ] procurement draft purchase order usage is explicit
- [ ] `outbox_events` coverage is explicit

---

## Event Contract Checklist

- [ ] `inventory-management.stock-below-reorder-point-detected` payload is explicit
- [ ] `inventory-management.cycle-count-variance-detected` payload is explicit
- [ ] `procurement.replenishment-draft-created` payload is explicit

---

## Tests Required Before Flow 08 Can Be Considered Complete

- [ ] repeated low-stock detection does not create duplicate drafts for the same unchanged condition
- [ ] cycle count approval is idempotent
- [ ] replenishment draft creation is post-commit only
- [ ] communications side effects do not change inventory or procurement truth

---

## Review Gate

Flow 08 may proceed only when:
- [ ] the full package exists
- [ ] canonical context docs are aligned
- [ ] event names match across docs
- [ ] repository contracts match across docs
- [ ] schema ownership matches across docs
