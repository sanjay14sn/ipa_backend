# Flow 04 Schema: Inventory Catalog and Stock Foundation

## Purpose

This document defines the persistence shape Flow 04 needs for inventory item master and stock foundation.

---

## Scope

This schema covers:
- inventory item master
- inventory locations
- inventory balances
- inventory level templates
- inventory-side durable outbox support

It does not cover:
- supplier terms
- purchase orders
- reservations
- receipts
- backorders
- cycle counts

---

## Context Ownership

Owning context:
- `inventory-management`

Read-only participant:
- `academic-catalog`

No other context may write:
- `inventory_items`
- `inventory_locations`
- `inventory_balances`
- `inventory_level_templates`

---

## Pictorial Schema Representation

```mermaid
erDiagram
    INVENTORY_ITEMS ||--o{ INVENTORY_BALANCES : has
    INVENTORY_LOCATIONS ||--o{ INVENTORY_BALANCES : scopes
    INVENTORY_ITEMS ||--o{ INVENTORY_LEVEL_TEMPLATES : templates
    INVENTORY_ITEMS ||--o{ OUTBOX_EVENTS : emits
```

---

## Tables

## 1. `inventory_items`

Required columns:
- `id`
- `sku`
- `item_code` nullable
- `iso_code` nullable
- `name`
- `description` nullable
- `category_id`
- `lifecycle_status`
- `inventory_type`
- `is_active`
- timestamps

Required constraints:
- primary key on `id`
- unique `sku`
- `lifecycle_status` constrained to documented values
- `inventory_type` constrained to documented values

## 2. `inventory_locations`

Required columns:
- `id`
- `code`
- `name`
- `gln` nullable
- `is_active`
- timestamps

Required constraints:
- unique `code`
- seed `MAIN_WH`

## 3. `inventory_balances`

Required columns:
- `id`
- `inventory_item_id`
- `location_id`
- `on_hand_qty`
- `reserved_qty`
- `on_order_qty`
- `weighted_average_cost`
- timestamps

Required constraints:
- unique `(inventory_item_id, location_id)`
- quantities are non-negative

## 4. `inventory_level_templates`

Required columns:
- `id`
- `level_id`
- `inventory_item_id`
- `default_quantity`
- timestamps

Required constraints:
- unique `(level_id, inventory_item_id)`
- `default_quantity > 0`

## 5. `outbox_events`

Required for later inventory-owned business events.

Required columns:
- `id`
- `aggregate_type`
- `aggregate_id`
- `event_name`
- `payload`
- `correlation_id`
- `occurred_at`
- `published_at` nullable
- `status`
- `created_at`

---

## Locked Decisions For Later Flows

- stock balances are location-aware from the start
- `MAIN_WH` is the first seeded live location
- canonical SKU is the primary identity
- item code and ISO code remain references only
- reservations and cycle counts will extend this schema later without changing ownership

---

## What This Schema Avoids On Purpose

- supplier fields on inventory-owned tables
- order allocation fields on inventory item rows
- shared ownership between inventory and catalog
- duplicated stock truth in order tables
