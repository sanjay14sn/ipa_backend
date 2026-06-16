-- Migration: 20260616120500-dispatch-order-items-add-certificate-id
-- The dispatch line item now points at the per-cert child row (the new dispatch
-- unit) via `certificateId`, which is also the re-dispatch idempotency key
-- (delete-by-certificateId before re-insert). `progressionId` is KEPT and stays
-- populated so the order/shipment/delivery-challan read paths, which re-derive
-- level/marks/instructor from it, are unchanged.
--
-- No backfill: the certificate pool starts empty (20260616120200), so there are
-- no issued child certs to link, and the old single-template dispatched certs
-- belonged to the discarded template model.

ALTER TABLE dispatch_order_items
  ADD COLUMN IF NOT EXISTS "certificateId" INTEGER NULL;

ALTER TABLE dispatch_order_items
  DROP CONSTRAINT IF EXISTS fk_doi_certificate;
ALTER TABLE dispatch_order_items
  ADD CONSTRAINT fk_doi_certificate
    FOREIGN KEY ("certificateId") REFERENCES student_level_certificates(id)
    ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS idx_doi_certificate_id
  ON dispatch_order_items ("certificateId");
