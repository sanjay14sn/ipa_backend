-- Migration: 20260611120000-create-student-stream-certifications
-- One row per (student, stream): created when the student completes the last
-- level of a stream (level cert approved). Carries the stream certificate
-- lifecycle (PENDING -> ISSUED) and dispatch lifecycle, mirroring the
-- certificate columns on student_level_progressions.

CREATE TABLE IF NOT EXISTS student_stream_certifications (
  id                          SERIAL PRIMARY KEY,
  "studentId"                 INT          NOT NULL REFERENCES students(id) ON DELETE CASCADE,
  "streamId"                  INT          NOT NULL REFERENCES stream(id)   ON DELETE RESTRICT,
  "programId"                 INT          NOT NULL,
  "franchiseId"               VARCHAR(255) NOT NULL,
  "certificateStatus"         VARCHAR(20)  NOT NULL DEFAULT 'PENDING',
  "certificateIssuedAt"       TIMESTAMPTZ  NULL,
  "certificatePdfPath"        VARCHAR(255) NULL,
  "certificateDispatchStatus" VARCHAR(20)  NOT NULL DEFAULT 'NOT_DISPATCHED',
  "certificateDispatchedAt"   TIMESTAMPTZ  NULL,
  "dispatchOrderId"           INT          NULL REFERENCES orders(id) ON DELETE SET NULL,
  "createdBy"                 INT          NOT NULL,
  "updatedBy"                 INT          NULL,
  "createdAt"                 TIMESTAMPTZ  NOT NULL DEFAULT NOW(),
  "updatedAt"                 TIMESTAMPTZ  NOT NULL DEFAULT NOW(),
  CONSTRAINT uq_ssc_student_stream UNIQUE ("studentId", "streamId"),
  CONSTRAINT chk_ssc_status CHECK ("certificateStatus" IN ('PENDING','ISSUED')),
  CONSTRAINT chk_ssc_dispatch_status CHECK ("certificateDispatchStatus" IN ('NOT_DISPATCHED','DISPATCHED'))
);

CREATE INDEX IF NOT EXISTS idx_ssc_franchise ON student_stream_certifications ("franchiseId");
CREATE INDEX IF NOT EXISTS idx_ssc_status    ON student_stream_certifications ("certificateStatus");
CREATE INDEX IF NOT EXISTS idx_ssc_dispatch  ON student_stream_certifications ("certificateDispatchStatus")
  WHERE "certificateStatus" = 'ISSUED';
CREATE INDEX IF NOT EXISTS idx_ssc_dispatch_order ON student_stream_certifications ("dispatchOrderId");
