-- Migration: 20260608120000-backfill-certificate-dispatch-order-items
--
-- Certificates dispatched via the bulk flow (CertificateDispatchService.confirmDispatch)
-- stamp the SLP row (student_level_progressions."dispatchOrderId") but historically did
-- NOT create a dispatch_order_items row. The order list/detail, shipment, and delivery-
-- challan read paths only read dispatch_order_items, so those dispatched certificates were
-- invisible on their order.
--
-- The application now writes a CERTIFICATE dispatch_order_items row at dispatch time. This
-- backfills the rows for certificates that were already dispatched before that change, so
-- pre-existing dispatch orders show their certificates immediately.
--
-- Idempotent: the NOT EXISTS guard skips progressions that already have a CERTIFICATE row,
-- so re-running is safe. Only currently-DISPATCHED certs pointing at a live order are
-- backfilled (cancelled orders revert the SLP to NOT_DISPATCHED, so they are excluded).
-- Students with a NULL programId are skipped ("programId" is NOT NULL on dispatch_order_items);
-- none are expected, but this avoids aborting the whole migration.

INSERT INTO dispatch_order_items
  ("orderId", "itemType", "studentId", "studentName", "rollNo", "dateOfBirth",
   "programId", "levelId", "progressionId", "marksObtained", "franchiseId",
   "createdAt", "updatedAt")
SELECT
  slp."dispatchOrderId",
  'CERTIFICATE',
  s.id,
  COALESCE(s.name, ''),
  COALESCE(s."rollNo", ''),
  s."dateOfBirth",
  s."programId",
  slp."levelId",
  slp.id,
  slp.marks,
  s."franchiseId",
  COALESCE(slp."certificateDispatchedAt", NOW()),
  NOW()
FROM student_level_progressions slp
JOIN students s ON s.id = slp."studentId"
JOIN orders o ON o.id = slp."dispatchOrderId"
WHERE slp."certificateStatus" = 'ISSUED'
  AND slp."certificateDispatchStatus" = 'DISPATCHED'
  AND slp."dispatchOrderId" IS NOT NULL
  AND s."programId" IS NOT NULL
  AND NOT EXISTS (
    SELECT 1
    FROM dispatch_order_items doi
    WHERE doi."itemType" = 'CERTIFICATE'
      AND doi."progressionId" = slp.id
  );
