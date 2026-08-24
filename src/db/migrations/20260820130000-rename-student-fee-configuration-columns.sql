-- Align student_fee_configurations columns with Sequelize camelCase convention
-- (matches practice_paper_attempts and other tables in this codebase).

ALTER TABLE student_fee_configurations RENAME COLUMN student_id TO "studentId";
ALTER TABLE student_fee_configurations RENAME COLUMN franchise_id TO "franchiseId";
ALTER TABLE student_fee_configurations RENAME COLUMN fee_rule TO "feeRule";
ALTER TABLE student_fee_configurations RENAME COLUMN registration_fee TO "registrationFee";
ALTER TABLE student_fee_configurations RENAME COLUMN course_fee TO "courseFee";
ALTER TABLE student_fee_configurations RENAME COLUMN total_payable TO "totalPayable";
ALTER TABLE student_fee_configurations RENAME COLUMN monthly_fee TO "monthlyFee";
ALTER TABLE student_fee_configurations RENAME COLUMN start_date TO "startDate";
ALTER TABLE student_fee_configurations RENAME COLUMN end_date TO "endDate";
ALTER TABLE student_fee_configurations RENAME COLUMN is_manual_end_date TO "isManualEndDate";
ALTER TABLE student_fee_configurations RENAME COLUMN duration_option TO "durationOption";
ALTER TABLE student_fee_configurations RENAME COLUMN duration_months TO "durationMonths";
ALTER TABLE student_fee_configurations RENAME COLUMN sessions_option TO "sessionsOption";
ALTER TABLE student_fee_configurations RENAME COLUMN sessions_per_month TO "sessionsPerMonth";
ALTER TABLE student_fee_configurations RENAME COLUMN installment_days TO "installmentDays";
ALTER TABLE student_fee_configurations RENAME COLUMN next_due_date TO "nextDueDate";
ALTER TABLE student_fee_configurations RENAME COLUMN next_due_amount TO "nextDueAmount";
ALTER TABLE student_fee_configurations RENAME COLUMN created_by TO "createdBy";
ALTER TABLE student_fee_configurations RENAME COLUMN updated_by TO "updatedBy";
ALTER TABLE student_fee_configurations RENAME COLUMN created_at TO "createdAt";
ALTER TABLE student_fee_configurations RENAME COLUMN updated_at TO "updatedAt";

DROP INDEX IF EXISTS idx_student_fee_configurations_franchise_id;
DROP INDEX IF EXISTS idx_student_fee_configurations_next_due_date;

CREATE INDEX IF NOT EXISTS idx_student_fee_configurations_franchise_id
  ON student_fee_configurations ("franchiseId");

CREATE INDEX IF NOT EXISTS idx_student_fee_configurations_next_due_date
  ON student_fee_configurations ("nextDueDate");
