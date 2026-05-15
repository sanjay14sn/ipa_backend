# Order inventory allocation — implementation plan (completed)

> For agentic workers: tasks below reflect shipped work as of 2026-05-14.

**Goal:** On `ORDER_MANAGEMENT_ORDER_PAID`, split each line into shelf-reserved vs backordered, persist `inventory_balances` (including `onOrderQty`), emit `INVENTORY_MANAGEMENT_ORDER_ALLOCATED` or `ORDER_BACKORDERED`, and update `order_items` via existing listeners.

**Architecture:** DDD-EDA unchanged — order-management publishes paid event; inventory-management allocates and publishes integration events; order-management applies allocation to the order aggregate.

---

## Tasks (checklist)

- [x] **Task 1:** `InventoryBalanceAggregate.allocateForPaidOrder`, `reduceOnOrderBy`, `reserve` delegates for `quantity > 0`; unit tests in `test/unit/inventory-balance-allocate-for-paid-order.spec.ts`.
- [x] **Task 2:** `AllocatePaidOrderService` uses `allocateForPaidOrder`, always `updateAggregate` when `orderedQty > 0`.
- [x] **Task 3:** `ReleaseCancelledOrderService` — `release(reservedQty)` then `reduceOnOrderBy(orderedQty)`.
- [x] **Task 4:** `OrderAggregate.applyAllocation` / `applyCancellationRelease` match `orderItemId` with `Number(...) === Number(...)`.
- [x] **Verification:** `npm run test:unit -- inventory-balance club-order-lines` (full `test:unit` has unrelated failing specs in this repo).

## Note: `onOrderQty` vs `receive()`

Customer orders increment `onOrderQty`; `receive()` still decrements `onOrderQty` when goods are received. If procurement also uses the same field, split fields in a follow-up.
