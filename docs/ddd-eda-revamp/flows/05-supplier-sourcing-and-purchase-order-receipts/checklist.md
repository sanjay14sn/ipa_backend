# Flow 05 Checklist: Supplier Sourcing and Purchase Order Receipts

## Purpose

This checklist is the readiness gate for Flow 05.

---

## Flow Summary

### Flow name
- `05-supplier-sourcing-and-purchase-order-receipts`

### Participating contexts
- `procurement`
- `inventory-management`
- `communications`

### Main business outcome
- receipt-posted supply facts are owned by procurement and applied by inventory through a durable event

---

## Required Documents For This Flow

### Flow package files
- `README.md`
- `events.md`
- `repositories.md`
- `schema.md`
- `checklist.md`
- `contexts/procurement.flow.md`
- `contexts/inventory-management.flow.md`
- `contexts/communications.flow.md`

### Canonical context files
- `contexts/procurement.context.md`
- `contexts/inventory-management.context.md`
- `contexts/communications.context.md`

---

## Architectural Decisions That Must Be Locked

- `procurement` owns suppliers, purchase orders, and receipts
- `inventory-management` owns stock truth
- stock-in is event-driven through `procurement.purchase-receipt-posted`
- `communications` remains side-effect only

---

## Business Logic Checklist

- [ ] supplier ownership is explicit
- [ ] sourcing terms are explicit
- [ ] only confirmed purchase orders can accept receipts
- [ ] receipt variance capture is explicit
- [ ] inventory stock-in is not a direct table write from procurement

---

## Repository And Read-Contract Checklist

- [ ] `ISupplierRepository` is explicit
- [ ] `IPurchaseOrderRepository` is explicit
- [ ] `IInventoryItemReadFacade` is explicit
- [ ] no cross-context write repository is exposed

---

## Schema Checklist

- [ ] `suppliers`
- [ ] `supplier_item_terms`
- [ ] `purchase_orders`
- [ ] `purchase_order_lines`
- [ ] `purchase_receipts`
- [ ] `purchase_receipt_lines`
- [ ] `outbox_events`

---

## Event Contract Checklist

- [ ] `procurement.purchase-receipt-posted` payload is explicit
- [ ] receipt event is post-commit only
- [ ] subscriber idempotency is explicit

---

## Tests Required Before Flow 05 Can Be Considered Complete

- [ ] purchase receipt posting fails for invalid order state
- [ ] receipt-posted events are emitted only once per committed action
- [ ] inventory stock-in handlers can deduplicate replay
- [ ] communications side effects do not change procurement truth

---

## Review Gate

Flow 05 may proceed only when:
- [ ] the full package exists
- [ ] canonical context docs are aligned
- [ ] event names match across docs
- [ ] repository contracts match across docs
- [ ] schema ownership matches across docs
