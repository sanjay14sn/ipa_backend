-- Migration: 20260528120000-create-ci-training-receivables
-- Introduces ci_training_receivables, a purpose-built receivable table that replaces
-- the four-table package/purchase system (ci_training_packages assignment rows,
-- ci_training_package_levels assignment rows, ci_training_purchases,
-- ci_training_purchase_packages). Catalog-level ci_training_packages rows
-- (where instructorId IS NULL) are unaffected.

CREATE TABLE ci_training_receivables (
  id                  SERIAL PRIMARY KEY,
  "instructorId"      INTEGER NOT NULL REFERENCES course_instructors(id),
  "programId"         INTEGER NOT NULL,
  "receivableOrder"   INTEGER NOT NULL,
  label               VARCHAR NOT NULL DEFAULT '',
  "levelFrom"         INTEGER NOT NULL,
  "levelTo"           INTEGER NOT NULL,
  "trainingLevelIds"  JSONB NOT NULL DEFAULT '[]',
  fee                 DECIMAL(10, 2) NOT NULL DEFAULT 0,
  status              VARCHAR NOT NULL DEFAULT 'pending',
  "paymentId"         INTEGER REFERENCES franchisee_payments(id),
  "paidAt"            TIMESTAMP,
  "waivedBy"          INTEGER,
  "waivedAt"          TIMESTAMP,
  "createdBy"         INTEGER,
  "updatedBy"         INTEGER,
  "createdAt"         TIMESTAMP NOT NULL DEFAULT NOW(),
  "updatedAt"         TIMESTAMP NOT NULL DEFAULT NOW(),
  CONSTRAINT uq_ci_training_receivables_instructor_order UNIQUE ("instructorId", "receivableOrder")
);

CREATE INDEX idx_ci_training_receivables_instructor_status
  ON ci_training_receivables ("instructorId", status);
