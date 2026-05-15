# Flow 08 Schema: Stock Monitoring, Replenishment, and Cycle Counting

## Purpose

This document defines the persistence shape Flow 08 needs for monitoring, cycle counts, and replenishment drafts.

---

## Scope

This schema covers:
- reorder policy usage on inventory records
- cycle count sessions and lines
- replenishment draft creation using procurement-owned purchase orders
- durable event publication for monitoring and replenishment

It does not cover:
- receipt posting
- order allocation
- shipment execution

---

## Context Ownership

Owning context for monitoring and counts:
- `inventory-management`

Owning context for replenishment draft:
- `procurement`

---

## Pictorial Schema Representation

```mermaid
erDiagram
    INVENTORY_ITEMS ||--o{ INVENTORY_BALANCES : monitors
    INVENTORY_LOCATIONS ||--o{ CYCLE_COUNT_SESSIONS : scopes
    CYCLE_COUNT_SESSIONS ||--o{ CYCLE_COUNT_LINES : contains
    PURCHASE_ORDERS ||--o{ OUTBOX_EVENTS : emits
```

---

## Tables

## 1. `inventory_items`

Required monitoring fields:
- `reorder_point`
- `safety_stock`
- `review_cycle_days`

## 2. `inventory_balances`

Required monitoring fields already present:
- `on_hand_qty`
- `reserved_qty`
- `on_order_qty`

## 3. `cycle_count_sessions`

Required columns:
- `id`
- `location_id`
- `status`
- `counted_at` nullable
- `approved_at` nullable
- `approved_by` nullable
- timestamps

## 4. `cycle_count_lines`

Required columns:
- `id`
- `cycle_count_session_id`
- `inventory_item_id`
- `system_qty`
- `counted_qty`
- `variance_qty`
- `variance_reason` nullable
- timestamps

## 5. `purchase_orders`

No new table is required for replenishment drafts.

Draft replenishment records use:
- `purchase_orders.status = 'draft'`
- clear source metadata linking the draft to monitoring input

## 6. `outbox_events`

Required for:
- `inventory-management.stock-below-reorder-point-detected`
- `inventory-management.cycle-count-variance-detected`
- `procurement.replenishment-draft-created`

---

## Locked Decisions For Later Flows

- low-stock monitoring is inventory-owned
- replenishment drafts are procurement-owned
- cycle count approval is explicit
- procurement draft creation does not imply confirmation

---

## What This Schema Avoids On Purpose

- a separate auto-purchase table outside procurement ownership
- silent cycle count variance application without audit
- communications-owned workflow tables
