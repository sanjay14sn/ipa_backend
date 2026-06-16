-- Migration: 20260616120400-create-student-level-certificates
-- Per-progression issued-certificate rows: ONE row per (progression x attached
-- template). A student_level_progression now has MANY certificates. This child
-- table carries the certificate + dispatch lifecycle that used to live inline on
-- student_level_progressions (those columns are kept, deprecated, for now). The
-- child row id (`certId`) is the new public certificate handle and the dispatch
-- line-item unit.

CREATE TABLE IF NOT EXISTS student_level_certificates (
  id                          SERIAL PRIMARY KEY,
  "progressionId"             INTEGER NOT NULL REFERENCES student_level_progressions(id)
                              ON DELETE CASCADE ON UPDATE CASCADE,
  -- RESTRICT (not CASCADE): a template that has been issued to students cannot
  -- be deleted from the pool — issued certificate history is protected.
  "certificateTemplateId"     INTEGER NOT NULL REFERENCES certificate_template(id)
                              ON DELETE RESTRICT ON UPDATE CASCADE,
  -- Denormalized from the progression (immutable per progression, captured at
  -- request time) so the cert list/search/dispatch queries join student/level/
  -- instructor directly instead of nesting through the progression.
  "studentId"                 INTEGER NOT NULL,
  "levelId"                   INTEGER NOT NULL,
  "instructorId"              INTEGER,
  "certificateStatus"         VARCHAR(20) NOT NULL DEFAULT 'NONE',
  "certificateRequestDate"    TIMESTAMPTZ,
  "certificateIssuedAt"       TIMESTAMPTZ,
  "certificatePdfPath"        VARCHAR,
  "rejectionReason"           VARCHAR,
  "certificateDispatchStatus" VARCHAR(20) NOT NULL DEFAULT 'NOT_DISPATCHED',
  "certificateDispatchedAt"   TIMESTAMPTZ,
  "dispatchOrderId"           INTEGER,
  "marks"                     DECIMAL(5,2),
  "createdBy"                 INTEGER NOT NULL,
  "updatedBy"                 INTEGER,
  "createdAt"                 TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  "updatedAt"                 TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE student_level_certificates
  DROP CONSTRAINT IF EXISTS chk_slc_cert_status;
ALTER TABLE student_level_certificates
  ADD CONSTRAINT chk_slc_cert_status
    CHECK ("certificateStatus" IN ('NONE','PENDING','ISSUED','REJECTED'));

ALTER TABLE student_level_certificates
  DROP CONSTRAINT IF EXISTS chk_slc_dispatch_status;
ALTER TABLE student_level_certificates
  ADD CONSTRAINT chk_slc_dispatch_status
    CHECK ("certificateDispatchStatus" IN ('NOT_DISPATCHED','DISPATCHED'));

ALTER TABLE student_level_certificates
  DROP CONSTRAINT IF EXISTS fk_slc_dispatch_order;
ALTER TABLE student_level_certificates
  ADD CONSTRAINT fk_slc_dispatch_order
    FOREIGN KEY ("dispatchOrderId") REFERENCES orders(id)
    ON DELETE SET NULL;

-- One row per (progression, template): re-requesting heals onto the same row.
CREATE UNIQUE INDEX IF NOT EXISTS student_level_certificates_progression_template_unique
  ON student_level_certificates ("progressionId", "certificateTemplateId");

CREATE INDEX IF NOT EXISTS idx_slc_progression
  ON student_level_certificates ("progressionId");

CREATE INDEX IF NOT EXISTS idx_slc_student
  ON student_level_certificates ("studentId");

CREATE INDEX IF NOT EXISTS idx_slc_dispatch_order
  ON student_level_certificates ("dispatchOrderId");

CREATE INDEX IF NOT EXISTS idx_slc_cert_dispatch_status
  ON student_level_certificates ("certificateDispatchStatus")
  WHERE "certificateStatus" = 'ISSUED';
