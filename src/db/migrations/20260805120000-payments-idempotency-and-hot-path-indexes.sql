-- Migration: 20260805120000-payments-idempotency-and-hot-path-indexes
--
-- Two problems on the money path, both from the rating pass:
--
-- 1. franchisee_payments.razorpayOrderId had no unique constraint, while the
--    capture path's idempotency guard is `SELECT ... FOR UPDATE` on that
--    column. A FOR UPDATE on a row that does not exist yet locks NOTHING, so
--    two concurrent captures of the same Razorpay order both find no row and
--    both insert. The unique index IS the guard; without it the lock is
--    decorative.
--
-- 2. franchisee_payments carried no indexes at all beyond its pkey, despite
--    being the table every webhook takes row locks on. Sequential scans that
--    take locks degrade into contention, not merely slow reads. order_items
--    and receivable_items are missing their parent FK indexes for the same
--    reason (Postgres does not auto-index foreign keys).
--
-- Uniqueness is added CONCURRENTLY-safe by building the index first and only
-- then relying on it: if duplicates already exist the CREATE fails loudly here
-- rather than silently corrupting later. Check before deploying:
--   SELECT "razorpayOrderId", count(*) FROM franchisee_payments
--    WHERE "razorpayOrderId" IS NOT NULL
--    GROUP BY 1 HAVING count(*) > 1;

BEGIN;

-- 1. Idempotency guards -------------------------------------------------------

-- Partial: rows predating gateway integration may carry NULL, and NULLs are
-- distinct in a plain unique index anyway — being explicit documents intent.
CREATE UNIQUE INDEX IF NOT EXISTS franchisee_payments_razorpay_order_unique
  ON franchisee_payments ("razorpayOrderId")
  WHERE "razorpayOrderId" IS NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS franchisee_payments_razorpay_payment_unique
  ON franchisee_payments ("razorpayPaymentId")
  WHERE "razorpayPaymentId" IS NOT NULL;

-- 2. franchisee_payments FK indexes ------------------------------------------

CREATE INDEX IF NOT EXISTS idx_franchisee_payments_order
  ON franchisee_payments ("orderId");

CREATE INDEX IF NOT EXISTS idx_franchisee_payments_agreement
  ON franchisee_payments ("agreementId");

CREATE INDEX IF NOT EXISTS idx_franchisee_payments_receivable_item
  ON franchisee_payments ("receivableItemId");

CREATE INDEX IF NOT EXISTS idx_franchisee_payments_franchisee
  ON franchisee_payments ("franchiseeId");

CREATE INDEX IF NOT EXISTS idx_franchisee_payments_course_instructor
  ON franchisee_payments ("courseInstructorId");

-- Admin payment lists filter by status and sort by recency.
CREATE INDEX IF NOT EXISTS idx_franchisee_payments_status_created
  ON franchisee_payments (status, "createdAt" DESC);

-- 3. Hot-path child FK indexes -----------------------------------------------

-- Every order detail read and every order list scans children by this column.
CREATE INDEX IF NOT EXISTS idx_order_items_order
  ON order_items ("orderId");

-- Receivable plan summaries scan items by plan.
CREATE INDEX IF NOT EXISTS idx_receivable_items_plan
  ON receivable_items ("planId");

COMMIT;
