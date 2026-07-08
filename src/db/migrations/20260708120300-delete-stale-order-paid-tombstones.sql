-- Migration: 20260708120300-delete-stale-order-paid-tombstones
-- Data fix for the ORDER_PAID idempotency landmine (audit F24).
--
-- The old order-paid listener recorded its idempotency tombstone BEFORE doing
-- the allocation work. If allocation then failed, the order stayed
-- PAID + PENDING_ALLOCATION forever while the tombstone blocked every replay
-- (the event pipeline is single-attempt, so nothing ever retried anyway).
-- The listener now records the tombstone inside the same transaction as the
-- allocation, and re-drive paths exist (admin /pay re-publish, allocation
-- refresh) — but they are useless for historical stuck orders as long as the
-- stale tombstones remain.
--
-- Deletes 'order-management.order-paid' idempotency rows for orders that are
-- PAID yet still PENDING_ALLOCATION: for these the tombstone provably lied
-- (allocation never completed — a completed allocation always moves the order
-- to ALLOCATED or BACKORDERED). After this, re-driving ORDER_PAID allocates
-- them normally.
--
-- CAVEAT — partial-allocation review: if a pre-fix allocation failed MIDWAY
-- (some lines' balances mutated in their own per-line transactions before the
-- failure), re-driving will re-apply those lines' demand on top of the earlier
-- partial writes (double-counted reservedQty/backorder demand on the affected
-- inventory_balances rows). The order itself stays consistent, but review
-- balances for the affected orders' items after re-drive. Deliberate trade-off:
-- unblocking stuck PAID orders matters more than pristine demand counters,
-- which stock adjustments can correct.
--
-- Idempotent: re-running deletes nothing further; orders already re-driven are
-- no longer PENDING_ALLOCATION and are not matched.

BEGIN;

DELETE FROM event_idempotency_records
WHERE "eventType" = 'order-management.order-paid'
  AND "aggregateId" IN (
    SELECT CAST(id AS VARCHAR)
    FROM orders
    WHERE "allocationStatus" = 'PENDING_ALLOCATION'
      AND "paymentStatus" = 'PAID'
  );

COMMIT;
