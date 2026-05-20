-- Migration: 20260521120000-add-program-id-to-orders
-- Adds a nullable program_id column to orders so each order can be scoped to a
-- single program. Going forward, CreateOrderService populates this from the
-- dominant student / instructor program. Legacy rows are backfilled best-effort
-- from existing line-item joins; rows that cannot be resolved are left NULL and
-- will simply not appear in program-scoped views.

ALTER TABLE orders
  ADD COLUMN IF NOT EXISTS "programId" INTEGER REFERENCES program(id);

-- Backfill from student-bearing lines (dominant program per order).
WITH student_modes AS (
  SELECT
    oi."orderId" AS order_id,
    s."programId" AS program_id,
    COUNT(*) AS hits,
    ROW_NUMBER() OVER (
      PARTITION BY oi."orderId"
      ORDER BY COUNT(*) DESC, s."programId" ASC
    ) AS rn
  FROM order_items oi
  JOIN students s ON s.id = oi."studentId"
  WHERE oi."studentId" IS NOT NULL
  GROUP BY oi."orderId", s."programId"
)
UPDATE orders o
SET "programId" = sm.program_id
FROM student_modes sm
WHERE sm.order_id = o.id
  AND sm.rn = 1
  AND o."programId" IS NULL;

-- Backfill remaining (CI-only) orders from instructor-bearing lines.
WITH ci_modes AS (
  SELECT
    oi."orderId" AS order_id,
    ci."programId" AS program_id,
    COUNT(*) AS hits,
    ROW_NUMBER() OVER (
      PARTITION BY oi."orderId"
      ORDER BY COUNT(*) DESC, ci."programId" ASC
    ) AS rn
  FROM order_items oi
  JOIN course_instructor ci ON ci.id = oi."instructorId"
  WHERE oi."instructorId" IS NOT NULL
  GROUP BY oi."orderId", ci."programId"
)
UPDATE orders o
SET "programId" = cm.program_id
FROM ci_modes cm
WHERE cm.order_id = o.id
  AND cm.rn = 1
  AND o."programId" IS NULL;

-- Filter index for program-scoped order queries.
CREATE INDEX IF NOT EXISTS idx_orders_franchise_program
  ON orders ("franchiseId", "programId")
  WHERE "programId" IS NOT NULL;
