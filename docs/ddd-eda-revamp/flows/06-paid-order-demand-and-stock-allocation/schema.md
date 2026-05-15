# Flow 06 Schema: Paid Order Demand and Stock Allocation

## Purpose

This document defines the persistence shape Flow 06 needs for order demand, reservation linkage, and backorder state.

---

## Scope

This schema covers:
- order demand state
- order line reservation-facing quantities
- inventory reservations
- inventory stock movement reasons related to allocation and release
- durable outbox support for order and inventory outcome events

It does not cover:
- shipment records
- procurement receipts
- cycle counts

---

## Context Ownership

Owning context for order tables:
- `order-management`

Owning context for reservation tables:
- `inventory-management`

No other context may write these tables directly.

---

## Pictorial Schema Representation

```mermaid
erDiagram
    ORDERS ||--o{ ORDER_ITEMS : contains
    ORDER_ITEMS ||--o{ INVENTORY_RESERVATIONS : drives
    INVENTORY_BALANCES ||--o{ INVENTORY_RESERVATIONS : reserves
    ORDERS ||--o{ OUTBOX_EVENTS : emits
    INVENTORY_BALANCES ||--o{ OUTBOX_EVENTS : emits
```

---

## Tables

## 1. `orders`

Required new or clarified columns:
- `paid_at` nullable
- `allocation_status`
- `fulfillment_status`
- `ready_to_ship_at` nullable
- `backordered_at` nullable

## 2. `order_items`

Required new or clarified columns:
- `reserved_qty`
- `backordered_qty`
- `fulfilled_qty`

## 3. `inventory_reservations`

Required columns:
- `id`
- `order_id`
- `order_line_id`
- `inventory_item_id`
- `location_id`
- `reserved_qty`
- `status`
- timestamps

Required constraints:
- unique `(order_line_id, inventory_item_id, location_id)` for active reservation state

## 4. `stock_movements`

Required reason coverage:
- `order-reserved`
- `order-backordered`
- `order-release`

## 5. `outbox_events`

Required for:
- `order-management.order-paid`
- `order-management.order-cancelled`
- `inventory-management.order-allocated`
- `inventory-management.order-backordered`
- `inventory-management.stock-released`

---

## Locked Decisions For Later Flows

- backorder is an allowed order outcome
- reservation ownership is inventory-owned
- full shipment readiness is deferred to Flow 07

---

## What This Schema Avoids On Purpose

- shipment records in order-management tables
- stock balance truth in order rows
- inventory-managed direct writes into order tables
