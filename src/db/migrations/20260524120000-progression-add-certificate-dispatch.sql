-- Migration: 20260524120000-progression-add-certificate-dispatch
-- Adds certificate dispatch lifecycle columns on student_level_progressions.
-- The SLP row IS the dispatch line item; FK points at the dispatch order header (orders.id),
-- not at dispatch_order_items.id. Backfills based on existing dispatch_order_items
-- rows that link back via progressionId so historical data reflects past dispatches.

ALTER TABLE student_level_progressions
  ADD COLUMN IF NOT EXISTS "certificateDispatchStatus" VARCHAR(20) NOT NULL DEFAULT 'NOT_DISPATCHED',
  ADD COLUMN IF NOT EXISTS "certificateDispatchedAt"   TIMESTAMPTZ NULL,
  ADD COLUMN IF NOT EXISTS "dispatchOrderId"           INT         NULL;

ALTER TABLE student_level_progressions
  DROP CONSTRAINT IF EXISTS chk_slp_dispatch_status;
ALTER TABLE student_level_progressions
  ADD CONSTRAINT chk_slp_dispatch_status
    CHECK ("certificateDispatchStatus" IN ('NOT_DISPATCHED','DISPATCHED'));

ALTER TABLE student_level_progressions
  DROP CONSTRAINT IF EXISTS fk_slp_dispatch_order;
ALTER TABLE student_level_progressions
  ADD CONSTRAINT fk_slp_dispatch_order
    FOREIGN KEY ("dispatchOrderId") REFERENCES orders(id)
    ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS idx_slp_cert_dispatch_status
  ON student_level_progressions ("certificateDispatchStatus")
  WHERE "certificateStatus" = 'ISSUED';

CREATE INDEX IF NOT EXISTS idx_slp_dispatch_order
  ON student_level_progressions ("dispatchOrderId");

-- Backfill: any progression already linked via dispatch_order_items inherits that item's orderId.
-- This makes pre-existing dispatched certs visible in the new lifecycle from day 1.
WITH first_order AS (
  SELECT DISTINCT ON ("progressionId")
    "progressionId", "orderId"
  FROM dispatch_order_items
  WHERE "itemType" = 'CERTIFICATE' AND "progressionId" IS NOT NULL
  ORDER BY "progressionId", id ASC
)
UPDATE student_level_progressions slp
SET "certificateDispatchStatus" = 'DISPATCHED',
    "certificateDispatchedAt"   = COALESCE(slp."certificateIssuedAt", o."createdAt", NOW()),
    "dispatchOrderId"           = fo."orderId"
FROM first_order fo
LEFT JOIN orders o ON o.id = fo."orderId"
WHERE slp.id = fo."progressionId"
  AND slp."certificateStatus" = 'ISSUED';
