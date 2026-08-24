BEGIN;

ALTER TABLE competitions
  ALTER COLUMN "franchiseBenefit" TYPE DECIMAL(10, 2)
  USING NULLIF(TRIM("franchiseBenefit"::text), '')::DECIMAL(10, 2);

COMMIT;
