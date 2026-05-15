# Flow 08 Events: Stock Monitoring, Replenishment, and Cycle Counting

## Purpose

This document locks the monitoring and replenishment events required by Flow 08.

---

## Required Event Inventory

Flow 08 requires:

1. `inventory-management.stock-below-reorder-point-detected`
2. `inventory-management.cycle-count-variance-detected`
3. `procurement.replenishment-draft-created`

---

## Event Ownership

Owned by `inventory-management`:
- `inventory-management.stock-below-reorder-point-detected`
- `inventory-management.cycle-count-variance-detected`

Owned by `procurement`:
- `procurement.replenishment-draft-created`

---

## Event Publication Rules

- monitoring events are published only after the relevant inventory state or approval action is persisted
- replenishment draft events are published only after draft purchase order persistence succeeds
- controllers do not publish these events

---

## Event Contract: `inventory-management.stock-below-reorder-point-detected`

### Meaning
An inventory item is below its configured reorder threshold.

### Minimum payload
- `eventId`
- `correlationId`
- `occurredAt`
- `inventoryItemId`
- `locationId`
- `onHandQty`
- `reservedQty`
- `onOrderQty`
- `reorderPoint`

---

## Event Contract: `inventory-management.cycle-count-variance-detected`

### Meaning
A cycle count found an approved variance requiring admin visibility and downstream awareness.

### Minimum payload
- `eventId`
- `correlationId`
- `occurredAt`
- `cycleCountSessionId`
- `inventoryItemId`
- `locationId`
- `systemQty`
- `countedQty`
- `varianceQty`

---

## Event Contract: `procurement.replenishment-draft-created`

### Meaning
A draft purchase order was created from inventory monitoring input.

### Minimum payload
- `eventId`
- `correlationId`
- `occurredAt`
- `purchaseOrderId`
- `supplierId`
- `lines`

---

## Idempotency Rules

- duplicate low-stock events must not create duplicate open draft replenishment records for the same unchanged condition
- duplicate variance events must not create duplicate admin alerts
- duplicate replenishment-draft-created delivery must not create duplicate notifications
