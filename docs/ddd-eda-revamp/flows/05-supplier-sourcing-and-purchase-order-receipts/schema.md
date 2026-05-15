# Flow 05 Schema: Supplier Sourcing and Purchase Order Receipts

## Purpose

This document defines the persistence shape Flow 05 needs for suppliers, sourcing terms, purchase orders, and receipts.

---

## Scope

This schema covers:
- suppliers
- supplier-item sourcing terms
- purchase orders
- purchase receipts
- durable receipt event publication

It does not cover:
- inventory balances
- order allocation
- shipment execution

---

## Context Ownership

Owning context:
- `procurement`

No other context may write:
- `suppliers`
- `supplier_item_terms`
- `purchase_orders`
- `purchase_order_lines`
- `purchase_receipts`
- `purchase_receipt_lines`

---

## Pictorial Schema Representation

```mermaid
erDiagram
    SUPPLIERS ||--o{ SUPPLIER_ITEM_TERMS : provides
    SUPPLIERS ||--o{ PURCHASE_ORDERS : receives
    PURCHASE_ORDERS ||--o{ PURCHASE_ORDER_LINES : contains
    PURCHASE_ORDERS ||--o{ PURCHASE_RECEIPTS : receives
    PURCHASE_RECEIPTS ||--o{ PURCHASE_RECEIPT_LINES : contains
    PURCHASE_ORDERS ||--o{ OUTBOX_EVENTS : emits
```

---

## Tables

## 1. `suppliers`

Required columns:
- `id`
- `code`
- `name`
- `contact_person` nullable
- `email` nullable
- `phone` nullable
- `address` nullable
- `city` nullable
- `state` nullable
- `gstin` nullable
- `is_active`
- timestamps

## 2. `supplier_item_terms`

Required columns:
- `id`
- `supplier_id`
- `inventory_item_id`
- `supplier_sku` nullable
- `is_preferred`
- `current_unit_cost`
- `lead_time_days`
- `moq`
- `case_pack`
- `last_received_at` nullable
- timestamps

Required constraints:
- unique `(supplier_id, inventory_item_id)`

## 3. `purchase_orders`

Required columns:
- `id`
- `supplier_id`
- `reference_no` nullable
- `status`
- `expected_delivery_at` nullable
- `notes` nullable
- `created_by`
- timestamps

## 4. `purchase_order_lines`

Required columns:
- `id`
- `purchase_order_id`
- `inventory_item_id`
- `ordered_qty`
- `received_qty`
- `unit_cost`
- timestamps

## 5. `purchase_receipts`

Required columns:
- `id`
- `purchase_order_id`
- `received_at`
- `received_by`
- `notes` nullable
- timestamps

## 6. `purchase_receipt_lines`

Required columns:
- `id`
- `purchase_receipt_id`
- `purchase_order_line_id`
- `inventory_item_id`
- `received_qty`
- `rejected_qty`
- `unit_cost`
- `variance_reason` nullable
- timestamps

## 7. `outbox_events`

Required for:
- `procurement.purchase-receipt-posted`

---

## Event Payload Mapping

`procurement.purchase-receipt-posted` maps from:
- `purchase_receipts.id`
- `purchase_receipts.purchase_order_id`
- `purchase_receipt_lines.purchase_order_line_id`
- `purchase_receipt_lines.inventory_item_id`
- `purchase_receipt_lines.received_qty`
- `purchase_receipt_lines.rejected_qty`
- `purchase_receipt_lines.unit_cost`

---

## Locked Decisions For Later Flows

- procurement owns supplier and receipt truth
- inventory consumes stock-in through durable events only
- replenishment draft generation is deferred to Flow 08

---

## What This Schema Avoids On Purpose

- inventory balance columns in procurement tables
- order-facing allocation fields on purchase order rows
- direct procurement writes into inventory-owned tables
