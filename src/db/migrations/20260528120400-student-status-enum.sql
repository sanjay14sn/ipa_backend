-- Replace isActive boolean with a 3-value status enum: active | inactive | completed

-- 1. Add the new column with a safe default
ALTER TABLE students ADD COLUMN status VARCHAR NOT NULL DEFAULT 'active';

-- 2. Backfill active/inactive from the existing boolean
UPDATE students SET status = CASE WHEN "isActive" THEN 'active' ELSE 'inactive' END;

-- 3. Backfill completed: students whose current level has no next level and whose
--    certificate for that level has been issued (they have graduated)
UPDATE students s
SET status = 'completed'
FROM levels l
WHERE s."levelId" = l.id
  AND l."nextLevelId" IS NULL
  AND EXISTS (
    SELECT 1 FROM student_level_progressions slp
    WHERE slp."studentId" = s.id
      AND slp."levelId" = s."levelId"
      AND slp."certificateStatus" = 'ISSUED'
  );

-- 4. Drop the old boolean column
ALTER TABLE students DROP COLUMN "isActive";
