-- Migration: 20260712120500-receivables-drop-templates
-- Partner-flow revamp step 5c: receivable_templates die — plan generation is now
-- terms-driven (the approval flows write downPayment/installmentMonths into the
-- agreement's terms; 20260712120100 backfilled them for existing agreements).
-- A defensive re-patch runs here for any agreement the earlier backfill missed,
-- then the templateId column and the table are dropped.

BEGIN;

-- defensive terms patch: installment agreements still missing installmentMonths
UPDATE agreements a
SET terms = a.terms || jsonb_strip_nulls(jsonb_build_object(
      'downPayment', t."downPaymentAmount",
      'installmentMonths', t."installmentMonths"))
FROM receivable_templates t
WHERE a.kind IN ('FRANCHISE','PROGRAM')
  AND (a.terms->'installmentMonths') IS NULL
  AND (a.terms->>'installment')::boolean IS TRUE
  AND t."sourceDraftId" = CASE WHEN a.kind = 'FRANCHISE' THEN a."franchiseId"
        ELSE 'program:' || a."franchiseId" || ':' || a."programId" END;

ALTER TABLE receivable_plans DROP CONSTRAINT IF EXISTS "receivable_plans_templateId_fkey";
ALTER TABLE receivable_plans DROP COLUMN IF EXISTS "templateId";
DROP TABLE IF EXISTS receivable_templates;

COMMIT;
