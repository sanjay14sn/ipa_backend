# Flow 05 Events: Supplier Sourcing and Purchase Order Receipts

## Purpose

This document locks the supply-side business events required by Flow 05.

---

## Required Event Inventory

Flow 05 requires:

1. `procurement.purchase-receipt-posted`

No other event is required for Flow 05 implementation readiness.

---

## Event Ownership

Required event owner:
- `procurement`

Future event files live in:

```text
src/modules/procurement/domain/events/
`-- purchase-receipt-posted.event.ts
```

---

## Event Publication Rules

- receipt events are published only after receipt persistence succeeds
- controllers do not publish events
- repositories do not publish events
- inventory stock mutation happens only after the posted receipt event is consumed

Required sequence:
1. load and validate purchase order aggregate
2. post receipt inside procurement
3. persist receipt and status update
4. write outbox entry
5. publish from committed outbox

---

## Event Contract: `procurement.purchase-receipt-posted`

### Meaning
A purchase receipt was successfully persisted against a procurement-owned purchase order.

### Trigger
- a confirmed purchase order accepts a receipt posting

### Minimum payload
- `eventId`
- `correlationId`
- `occurredAt`
- `purchaseOrderId`
- `supplierId`
- `receiptId`
- `lines`

### `lines` minimum shape
- `purchaseOrderLineId`
- `inventoryItemId`
- `receivedQty`
- `rejectedQty`
- `unitCost`

### Subscriber expectation
- `inventory-management` treats this as the source of truth for inbound stock application
- `communications` may react when variance or admin-visible outcomes exist

---

## Optional Event Ideas For Later Flows

- `procurement.replenishment-draft-created`
- `procurement.purchase-order-cancelled`
- `procurement.purchase-receipt-variance-detected`

These are not required for Flow 05 implementation readiness.

---

## Idempotency Rules

### Publisher rules
- repeated receipt posting of the same unchanged business action must not emit duplicate posted events

### Subscriber rules
- deduplicate by `eventId`
- stock and cost updates must not be applied twice
