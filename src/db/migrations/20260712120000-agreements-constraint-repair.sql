-- Migration: 20260712120000-agreements-constraint-repair
-- Partner-flow revamp step 1 (no behavior change): re-assert migration-declared
-- objects that are absent from sync()-built databases (audit F3 drift), harden
-- deletion semantics on agreements (financial/legal history must not cascade
-- away), and small riders: duplicate `code` uniques, notifications recipient
-- CHECK, course_instructor status slim-down (Training/Payment were unreachable
-- workflow states; operational truth derives from agreements).

BEGIN;

-- 1. agreements.status hardening ------------------------------------------------
UPDATE agreements SET status = 'Draft' WHERE status IS NULL;
ALTER TABLE agreements ALTER COLUMN status SET NOT NULL;

-- 2. contentTemplateId FK (declared by 20260616120100, absent from sync-built DBs)
ALTER TABLE agreements DROP CONSTRAINT IF EXISTS "agreements_contentTemplateId_fkey";
ALTER TABLE agreements DROP CONSTRAINT IF EXISTS fk_agreements_content_template;
ALTER TABLE agreements
  ADD CONSTRAINT fk_agreements_content_template
    FOREIGN KEY ("contentTemplateId") REFERENCES program_agreement_template(id)
    ON UPDATE CASCADE ON DELETE RESTRICT;

-- 3. agreements FK deletion semantics: CASCADE/SET NULL -> RESTRICT --------------
ALTER TABLE agreements DROP CONSTRAINT IF EXISTS "agreements_franchiseId_fkey";
ALTER TABLE agreements
  ADD CONSTRAINT "agreements_franchiseId_fkey"
    FOREIGN KEY ("franchiseId") REFERENCES franchise(id)
    ON UPDATE CASCADE ON DELETE RESTRICT;

ALTER TABLE agreements DROP CONSTRAINT IF EXISTS "agreements_franchiseeId_fkey";
ALTER TABLE agreements
  ADD CONSTRAINT "agreements_franchiseeId_fkey"
    FOREIGN KEY ("franchiseeId") REFERENCES franchisee(id)
    ON UPDATE CASCADE ON DELETE RESTRICT;

ALTER TABLE agreements DROP CONSTRAINT IF EXISTS "agreements_courseInstructorId_fkey";
ALTER TABLE agreements
  ADD CONSTRAINT "agreements_courseInstructorId_fkey"
    FOREIGN KEY ("courseInstructorId") REFERENCES course_instructor(id)
    ON UPDATE CASCADE ON DELETE RESTRICT;

ALTER TABLE agreements DROP CONSTRAINT IF EXISTS "agreements_programId_fkey";
ALTER TABLE agreements
  ADD CONSTRAINT "agreements_programId_fkey"
    FOREIGN KEY ("programId") REFERENCES program(id)
    ON UPDATE CASCADE ON DELETE RESTRICT;
-- (agreements_paymentId_fkey left as-is: the column is dropped by 20260712120100.)

-- 4. student_level_progressions dispatch objects (declared by 20260524120000) ----
ALTER TABLE student_level_progressions DROP CONSTRAINT IF EXISTS chk_slp_dispatch_status;
ALTER TABLE student_level_progressions
  ADD CONSTRAINT chk_slp_dispatch_status
    CHECK ("certificateDispatchStatus" IN ('NOT_DISPATCHED','DISPATCHED'));

ALTER TABLE student_level_progressions DROP CONSTRAINT IF EXISTS fk_slp_dispatch_order;
ALTER TABLE student_level_progressions
  ADD CONSTRAINT fk_slp_dispatch_order
    FOREIGN KEY ("dispatchOrderId") REFERENCES orders(id)
    ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS idx_slp_cert_dispatch_status
  ON student_level_progressions ("certificateDispatchStatus")
  WHERE "certificateStatus" = 'ISSUED';

CREATE INDEX IF NOT EXISTS idx_slp_dispatch_order
  ON student_level_progressions ("dispatchOrderId");

-- 5. student_level_certificates: template FK must not cascade issued-cert history
ALTER TABLE student_level_certificates DROP CONSTRAINT IF EXISTS "student_level_certificates_certificateTemplateId_fkey";
ALTER TABLE student_level_certificates
  ADD CONSTRAINT "student_level_certificates_certificateTemplateId_fkey"
    FOREIGN KEY ("certificateTemplateId") REFERENCES certificate_template(id)
    ON UPDATE CASCADE ON DELETE RESTRICT;

-- 6. outbox_events: repair the sync() shape (20260708120000 declared NOT NULL + defaults)
UPDATE outbox_events SET "occurredAt" = COALESCE("occurredAt", "createdAt", NOW()) WHERE "occurredAt" IS NULL;
ALTER TABLE outbox_events ALTER COLUMN "occurredAt" SET NOT NULL;
ALTER TABLE outbox_events ALTER COLUMN "occurredAt" SET DEFAULT NOW();
ALTER TABLE outbox_events ALTER COLUMN "createdAt" SET DEFAULT NOW();

-- 7. duplicate UNIQUE artifacts: keep the *_key constraints, drop the shadow indexes
DROP INDEX IF EXISTS franchise_code_unique;
DROP INDEX IF EXISTS students_code_unique;

-- 8. notifications recipient vocabulary (course-instructor added by this release)
ALTER TABLE notifications DROP CONSTRAINT IF EXISTS chk_notifications_recipient_type;
ALTER TABLE notifications
  ADD CONSTRAINT chk_notifications_recipient_type
    CHECK ("recipientType" IN ('admin','franchisee','course-instructor'));

-- 9. course_instructor status slim-down: Training/Payment were reachable only via
--    admin-setup/bulk-import; review vocabulary is Pending/Approved/Rejected.
UPDATE course_instructor SET status = 'Approved' WHERE status IN ('Training','Payment');
ALTER TABLE course_instructor DROP CONSTRAINT IF EXISTS chk_course_instructor_status;
ALTER TABLE course_instructor
  ADD CONSTRAINT chk_course_instructor_status
    CHECK (status IN ('Pending','Approved','Rejected'));

COMMIT;
