# Flow 07 Schema: Full Shipment Readiness and Dispatch

## Purpose

This document defines the persistence shape Flow 07 needs for ready-to-ship state and shipment execution.

---

## Scope

This schema covers:
- order readiness fields
- shipment records
- durable readiness and shipment event publication

It does not cover:
- stock allocation
- procurement receipts
- replenishment logic

---

## Context Ownership

Owning context for readiness state:
- `order-management`

Owning context for shipment state:
- `fulfillment`

---

## Pictorial Schema Representation

```mermaid
erDiagram
    ORDERS ||--o| SHIPMENTS : becomes
    ORDERS ||--o{ OUTBOX_EVENTS : emits
    SHIPMENTS ||--o{ OUTBOX_EVENTS : emits
```

---

## Tables

## 1. `orders`

Required fields already present or added in earlier flow:
- `allocation_status`
- `fulfillment_status`
- `ready_to_ship_at`

Required rule:
- `ready_to_ship_at` is set only when the order is fully allocated

## 2. `shipments`

Required columns:
- `id`
- `order_id`
- `franchise_id`
- `status`
- `dc_pdf_path` nullable
- `tracking_number` nullable
- `carrier` nullable
- `notes` nullable
- `verified_by` nullable
- `verified_at` nullable
- `shipped_by` nullable
- `shipped_at` nullable
- `delivered_at` nullable
- `cancelled_by` nullable
- `cancelled_at` nullable
- timestamps

Required constraints:
- unique `order_id`

## 3. `outbox_events`

Required for:
- `order-management.order-ready-to-ship`
- `fulfillment.shipment-created`

---

## Locked Decisions For Later Flows

- one shipment per order is acceptable while partial shipments remain out of scope
- shipment creation is blocked unless the order is fully ready

---

## What This Schema Avoids On Purpose

- partial shipment line tables
- inventory balance columns in shipment rows
- fulfillment-owned writes into order storage
