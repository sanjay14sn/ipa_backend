-- Align student_fee_payments columns with Sequelize camelCase convention
-- (same pattern as 20260820130000-rename-student-fee-configuration-columns.sql).

ALTER TABLE student_fee_payments RENAME COLUMN student_id TO "studentId";
ALTER TABLE student_fee_payments RENAME COLUMN franchise_id TO "franchiseId";
ALTER TABLE student_fee_payments RENAME COLUMN due_date TO "dueDate";
ALTER TABLE student_fee_payments RENAME COLUMN paid_at TO "paidAt";
ALTER TABLE student_fee_payments RENAME COLUMN installment_label TO "installmentLabel";
ALTER TABLE student_fee_payments RENAME COLUMN installment_sequence TO "installmentSequence";
ALTER TABLE student_fee_payments RENAME COLUMN created_by TO "createdBy";
ALTER TABLE student_fee_payments RENAME COLUMN created_at TO "createdAt";
ALTER TABLE student_fee_payments RENAME COLUMN updated_at TO "updatedAt";

DROP INDEX IF EXISTS idx_student_fee_payments_student_id;
DROP INDEX IF EXISTS idx_student_fee_payments_franchise_id;
DROP INDEX IF EXISTS idx_student_fee_payments_student_sequence;

CREATE INDEX IF NOT EXISTS idx_student_fee_payments_student_id
  ON student_fee_payments ("studentId");

CREATE INDEX IF NOT EXISTS idx_student_fee_payments_franchise_id
  ON student_fee_payments ("franchiseId");

CREATE UNIQUE INDEX IF NOT EXISTS idx_student_fee_payments_student_sequence
  ON student_fee_payments ("studentId", "installmentSequence")
  WHERE "installmentSequence" IS NOT NULL;

-- DOWN
-- (forward-only; restore snake_case manually if needed)
