CREATE TABLE IF NOT EXISTS student_fee_configurations (
  id SERIAL PRIMARY KEY,
  student_id INTEGER NOT NULL UNIQUE REFERENCES students(id) ON DELETE CASCADE,
  franchise_id VARCHAR(255) NOT NULL,
  fee_rule VARCHAR(64) NOT NULL,
  registration_fee NUMERIC(10, 2) NOT NULL DEFAULT 0,
  course_fee NUMERIC(10, 2) NOT NULL DEFAULT 0,
  total_payable NUMERIC(10, 2) NOT NULL DEFAULT 0,
  monthly_fee NUMERIC(10, 2) NOT NULL DEFAULT 0,
  start_date DATE NOT NULL,
  end_date DATE NOT NULL,
  is_manual_end_date BOOLEAN NOT NULL DEFAULT FALSE,
  duration_option VARCHAR(16) NOT NULL DEFAULT 'level',
  duration_months INTEGER NOT NULL DEFAULT 3,
  sessions_option VARCHAR(16) NOT NULL DEFAULT '4',
  sessions_per_month INTEGER NOT NULL DEFAULT 4,
  installment_days INTEGER NOT NULL DEFAULT 30,
  next_due_date DATE,
  next_due_amount NUMERIC(10, 2),
  created_by INTEGER,
  updated_by INTEGER,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_student_fee_configurations_franchise_id
  ON student_fee_configurations (franchise_id);

CREATE INDEX IF NOT EXISTS idx_student_fee_configurations_next_due_date
  ON student_fee_configurations (next_due_date);
