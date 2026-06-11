-- Migration: 20260611120200-dispatch-order-items-add-stream-certification-id
-- Stream certificates dispatched through the bulk-dispatch flow are mirrored
-- into dispatch_order_items (the order/shipment/DC read paths only read this
-- table). streamCertificationId is the idempotency key for the
-- delete-then-insert guard, exactly like progressionId is for level certs.

ALTER TABLE dispatch_order_items
  ADD COLUMN IF NOT EXISTS "streamCertificationId" INT NULL REFERENCES student_stream_certifications(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS idx_doi_stream_certification ON dispatch_order_items ("streamCertificationId");
