-- Migration: 20260519120000-drop-program-id-from-franchise
-- Drop the legacy 1:1 franchise → program FK.
-- Program info now lives on agreements.programId.

-- Safety check: ensure no franchise has a programId without at least one agreement.
DO $$
DECLARE
  orphan_count INT;
BEGIN
  SELECT COUNT(*) INTO orphan_count
  FROM franchise f
  WHERE f."programId" IS NOT NULL
    AND NOT EXISTS (
      SELECT 1 FROM agreements a WHERE a."franchiseId" = f.id
    );
  IF orphan_count > 0 THEN
    RAISE EXCEPTION
      'Refusing to drop franchise.programId: % franchises have programId but no agreements',
      orphan_count;
  END IF;
END $$;

ALTER TABLE franchise DROP CONSTRAINT IF EXISTS "franchise_programId_fkey";
ALTER TABLE franchise DROP COLUMN IF EXISTS "programId";
