-- Migration: 20260612090000-drop-student-stream-certifications
-- Stream completion certificates are no longer tracked as separate entities.
-- The stream certificate is rendered as PAGE 2 of the last level's
-- certificate PDF (see StudentLevelProgressionService.buildStreamCompletionPage),
-- so it shares the level certificate's issuance email, viewing endpoints, and
-- dispatch lifecycle. This drops the standalone tracking table and the
-- dispatch_order_items column that referenced it.

DROP TABLE IF EXISTS student_stream_certifications;

ALTER TABLE dispatch_order_items DROP COLUMN IF EXISTS "streamCertificationId";
