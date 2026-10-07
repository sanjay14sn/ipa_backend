CREATE TABLE IF NOT EXISTS student_fee_payments (
  id SERIAL PRIMARY KEY,
  student_id INTEGER NOT NULL REFERENCES students(id) ON DELETE CASCADE,
  franchise_id VARCHAR(255) NOT NULL,
  amount NUMERIC(10, 2) NOT NULL,
  due_date DATE,
  paid_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  installment_label VARCHAR(255) NOT NULL,
  created_by INTEGER,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_student_fee_payments_student_id
  ON student_fee_payments (student_id);

CREATE INDEX IF NOT EXISTS idx_student_fee_payments_franchise_id
  ON student_fee_payments (franchise_id);

-- DOWN
-- DROP TABLE IF EXISTS student_fee_payments;
