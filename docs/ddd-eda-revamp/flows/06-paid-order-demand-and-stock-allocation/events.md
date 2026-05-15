# Flow 06 Events: Paid Order Demand and Stock Allocation

## Purpose

This document locks the demand and allocation events required by Flow 06.

---

## Required Event Inventory

Flow 06 requires:

1. `order-management.order-paid`
2. `order-management.order-cancelled`
3. `inventory-management.order-allocated`
4. `inventory-management.order-backordered`
5. `inventory-management.stock-released`

---

## Event Ownership

Owned by `order-management`:
- `order-management.order-paid`
- `order-management.order-cancelled`

Owned by `inventory-management`:
- `inventory-management.order-allocated`
- `inventory-management.order-backordered`
- `inventory-management.stock-released`

---

## Event Publication Rules

- order events are published only after order persistence succeeds
- inventory outcome events are published only after reservation or release persistence succeeds
- repositories do not publish events
- controllers do not publish events

---

## Event Contract: `order-management.order-paid`

### Meaning
A paid order now represents actionable inventory demand.

### Minimum payload
- `eventId`
- `correlationId`
- `occurredAt`
- `orderId`
- `franchiseId`
- `franchiseeId`
- `lines`

### `lines` minimum shape
- `orderLineId`
- `inventoryItemId`
- `orderedQty`

---

## Event Contract: `order-management.order-cancelled`

### Meaning
An active order demand is withdrawn and any reservation must be released.

### Minimum payload
- `eventId`
- `correlationId`
- `occurredAt`
- `orderId`
- `franchiseId`
- `lines`

### `lines` minimum shape
- `orderLineId`
- `inventoryItemId`
- `reservedQty`

---

## Event Contract: `inventory-management.order-allocated`

### Meaning
All required demand for the order was successfully reserved.

### Minimum payload
- `eventId`
- `correlationId`
- `occurredAt`
- `orderId`
- `lines`

### `lines` minimum shape
- `orderLineId`
- `inventoryItemId`
- `reservedQty`

---

## Event Contract: `inventory-management.order-backordered`

### Meaning
The paid order could not be fully reserved yet.

### Minimum payload
- `eventId`
- `correlationId`
- `occurredAt`
- `orderId`
- `lines`

### `lines` minimum shape
- `orderLineId`
- `inventoryItemId`
- `reservedQty`
- `backorderedQty`

---

## Event Contract: `inventory-management.stock-released`

### Meaning
Reservation previously tied to an order demand has been released.

### Minimum payload
- `eventId`
- `correlationId`
- `occurredAt`
- `orderId`
- `lines`

### `lines` minimum shape
- `orderLineId`
- `inventoryItemId`
- `releasedQty`

---

## Idempotency Rules

- repeated delivery of paid or cancelled events must not create duplicate inventory mutation
- repeated delivery of inventory outcome events must not double-update order rows
- consumers deduplicate by `eventId`
