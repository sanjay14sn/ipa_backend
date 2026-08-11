-- Migration: 20260811120000-create-course-instructor-franchises
--
-- Multi-franchise CIs (docs/ci-multi-franchise/01-design.md): one CI can be
-- attached to several franchises, each attachment backed by its own CI
-- agreement. This table is the membership ledger. The HANDLER franchise is
-- NOT flagged here — handler identity lives solely in
-- course_instructor."franchiseId" so the two can never drift; the handler's
-- own attachment still gets a row so franchise-scoped queries stay uniform.
--
-- Detach flips status to REMOVED (re-attach revives the row), so the
-- uniqueness guard is partial on ACTIVE rows only.
--
-- Backfill: every existing CI (any review status — Pending applications must
-- keep appearing in the membership-joined franchisee list) becomes an ACTIVE
-- member of its current franchise, dated to the CI row's creation.
--
-- Must run BEFORE the backend build that joins course_instructor_franchises
-- in the franchisee CI list (see docs/ci-multi-franchise/02-rollout.md).

BEGIN;

CREATE TABLE IF NOT EXISTS course_instructor_franchises (
  id SERIAL PRIMARY KEY,
  instructor_id INTEGER NOT NULL REFERENCES course_instructor(id) ON UPDATE CASCADE ON DELETE RESTRICT,
  franchise_id VARCHAR(255) NOT NULL REFERENCES franchise(id) ON UPDATE CASCADE ON DELETE RESTRICT,
  status VARCHAR(16) NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE', 'REMOVED')),
  attached_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  attached_by INTEGER NULL,
  removed_at TIMESTAMPTZ NULL,
  removed_by INTEGER NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_ci_franchises_active
  ON course_instructor_franchises (instructor_id, franchise_id)
  WHERE status = 'ACTIVE';

CREATE INDEX IF NOT EXISTS idx_ci_franchises_franchise_active
  ON course_instructor_franchises (franchise_id)
  WHERE status = 'ACTIVE';

CREATE INDEX IF NOT EXISTS idx_ci_franchises_instructor
  ON course_instructor_franchises (instructor_id);

INSERT INTO course_instructor_franchises
  (instructor_id, franchise_id, status, attached_at, created_at, updated_at)
SELECT ci.id, ci."franchiseId", 'ACTIVE', ci."createdAt", NOW(), NOW()
FROM course_instructor ci
WHERE NOT EXISTS (
  SELECT 1 FROM course_instructor_franchises m
  WHERE m.instructor_id = ci.id AND m.franchise_id = ci."franchiseId" AND m.status = 'ACTIVE'
);

COMMIT;
