ALTER TABLE student_fee_payments
  ADD COLUMN IF NOT EXISTS installment_sequence INTEGER;

CREATE UNIQUE INDEX IF NOT EXISTS idx_student_fee_payments_student_sequence
  ON student_fee_payments (student_id, installment_sequence)
  WHERE installment_sequence IS NOT NULL;

-- DOWN
-- DROP INDEX IF EXISTS idx_student_fee_payments_student_sequence;
-- ALTER TABLE student_fee_payments DROP COLUMN IF EXISTS installment_sequence;
