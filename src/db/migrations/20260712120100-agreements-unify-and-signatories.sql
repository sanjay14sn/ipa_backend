-- Migration: 20260712120100-agreements-unify-and-signatories
-- Partner-flow revamp step 3: ONE agreements table for franchise, program and CI
-- agreements. Adds kind/origin/supersedesId/terms/activatedAt, backfills terms
-- from the flat columns (+ receivable_templates / the live plan for installment
-- inputs), dedupes live scopes, creates agreement_signatories (replacing the
-- signed/ciSigned/franchiseeSigned booleans), merges ci_agreements in, then
-- drops the folded columns and the ci_agreements table.
-- Ordering contract: runs BEFORE 20260712120400 (which drops ci_training_receivables)
-- and BEFORE 20260712120500 (which drops receivable_templates) — both are read here.

BEGIN;

-- (a) new columns ----------------------------------------------------------------
ALTER TABLE agreements
  ADD COLUMN IF NOT EXISTS kind            VARCHAR(16),
  ADD COLUMN IF NOT EXISTS origin          VARCHAR(16),
  ADD COLUMN IF NOT EXISTS "supersedesId"  INTEGER,
  ADD COLUMN IF NOT EXISTS terms           JSONB,
  ADD COLUMN IF NOT EXISTS "activatedAt"   TIMESTAMPTZ;

ALTER TABLE agreements DROP CONSTRAINT IF EXISTS "agreements_supersedesId_fkey";
ALTER TABLE agreements
  ADD CONSTRAINT "agreements_supersedesId_fkey"
    FOREIGN KEY ("supersedesId") REFERENCES agreements(id)
    ON UPDATE CASCADE ON DELETE RESTRICT;

-- (b) kind/origin backfill from type ----------------------------------------------
UPDATE agreements SET origin = 'NEW',
  kind = CASE type WHEN 'NEW_FRANCHISE' THEN 'FRANCHISE'
                   WHEN 'NEW_PROGRAM'   THEN 'PROGRAM'
                   WHEN 'CI_AGREEMENT'  THEN 'CI' END
WHERE type <> 'RENEWAL';

-- RENEWAL rows: predecessor's kind + supersedes chain via metadata link
UPDATE agreements a SET origin = 'RENEWAL', "supersedesId" = p.id,
  kind = CASE p.type WHEN 'NEW_FRANCHISE' THEN 'FRANCHISE' ELSE 'PROGRAM' END
FROM agreements p
WHERE a.type = 'RENEWAL'
  AND (a.metadata->>'renewalOfAgreementId') ~ '^[0-9]+$'
  AND p.id = (a.metadata->>'renewalOfAgreementId')::int;

-- RENEWAL rows without a metadata link: only the franchise-level renewal path
-- produced these; chain best-effort to the newest older FRANCHISE row.
UPDATE agreements SET kind = 'FRANCHISE', origin = 'RENEWAL'
WHERE type = 'RENEWAL' AND kind IS NULL;

UPDATE agreements a SET "supersedesId" = (
  SELECT p.id FROM agreements p
  WHERE p."franchiseId" = a."franchiseId" AND p.kind = 'FRANCHISE' AND p.id < a.id
  ORDER BY p.id DESC LIMIT 1)
WHERE a.origin = 'RENEWAL' AND a."supersedesId" IS NULL;

-- (c) activatedAt for rows that ever went live ------------------------------------
UPDATE agreements SET "activatedAt" = COALESCE("dateOfSigning", "franchiseeSignedAt", "updatedAt")
WHERE status IN ('Valid','Suspended','Expired') AND "activatedAt" IS NULL;

-- (d) terms backfill --------------------------------------------------------------
-- FRANCHISE/PROGRAM: flat columns + installment inputs from receivable_templates,
-- falling back to the live receivable plan (dry-run R6: agreement 1 has a plan but
-- no template — installmentMonths := count of installment items, downPayment :=
-- the down-payment item's principal).
UPDATE agreements a SET terms = jsonb_strip_nulls(jsonb_build_object(
  'version', 1,
  'franchiseFee',   a."franchiseFee",
  'monthlyFee',     a."monthlyFee",
  'materialCost',   a."materialCost",
  'kitCost',        a."kitCost",
  'royalty',        a.royalty,
  'ciShare',        a."ciShare",
  'franchiseShare', a."franchiseShare",
  'installment',    COALESCE(a.installment, false),
  'downPayment', COALESCE(
    (SELECT t."downPaymentAmount" FROM receivable_templates t
      WHERE t."sourceDraftId" = CASE WHEN a.kind = 'FRANCHISE' THEN a."franchiseId"
            ELSE 'program:' || a."franchiseId" || ':' || a."programId" END
      ORDER BY t.id DESC LIMIT 1),
    (SELECT i."principalAmount" FROM receivable_plans p
       JOIN receivable_items i ON i."planId" = p.id AND i.kind = 'down-payment'
      WHERE p."agreementId" = a.id LIMIT 1)),
  'installmentMonths', COALESCE(
    (SELECT t."installmentMonths" FROM receivable_templates t
      WHERE t."sourceDraftId" = CASE WHEN a.kind = 'FRANCHISE' THEN a."franchiseId"
            ELSE 'program:' || a."franchiseId" || ':' || a."programId" END
      ORDER BY t.id DESC LIMIT 1),
    (SELECT NULLIF(count(*), 0) FROM receivable_plans p
       JOIN receivable_items i ON i."planId" = p.id AND i.kind = 'installment'
      WHERE p."agreementId" = a.id)),
  'gst', jsonb_build_object(
    'franchiseFee', COALESCE(a."gstFranchiseFee", false),
    'royalty',      COALESCE(a."gstRoyalty", false),
    'materialCost', COALESCE(a."gstMaterialCost", false))
)) WHERE a.kind IN ('FRANCHISE','PROGRAM');

-- Legacy CI-typed rows on agreements (0 in current data; handled defensively)
UPDATE agreements SET terms = jsonb_strip_nulls(jsonb_build_object('version', 1, 'ciShare', "ciShare"))
WHERE kind = 'CI' AND terms IS NULL;

-- (e) dedupe live franchise/program scopes (newest-activated wins) ------------------
WITH ranked AS (
  SELECT id, ROW_NUMBER() OVER (
      PARTITION BY "franchiseId", COALESCE("programId", -1), kind
      ORDER BY "activatedAt" DESC NULLS LAST, id DESC) AS rn
  FROM agreements
  WHERE kind IN ('FRANCHISE','PROGRAM') AND status IN ('Approved','Valid','Suspended'))
UPDATE agreements a SET status = 'Superseded'
FROM ranked r WHERE a.id = r.id AND r.rn > 1;

-- best-effort supersedes chain across each scope (newest -> next-older), only where NULL
WITH chain AS (
  SELECT id, LEAD(id) OVER (
      PARTITION BY "franchiseId", COALESCE("programId", -1), kind
      ORDER BY "activatedAt" DESC NULLS LAST, id DESC) AS older_id
  FROM agreements
  WHERE kind IN ('FRANCHISE','PROGRAM') AND status IN ('Approved','Valid','Suspended','Superseded'))
UPDATE agreements a SET "supersedesId" = c.older_id
FROM chain c WHERE a.id = c.id AND c.older_id IS NOT NULL AND a."supersedesId" IS NULL;

-- (f) agreement_signatories --------------------------------------------------------
CREATE TABLE IF NOT EXISTS agreement_signatories (
  id SERIAL PRIMARY KEY,
  agreement_id INT NOT NULL REFERENCES agreements(id) ON UPDATE CASCADE ON DELETE RESTRICT,
  role VARCHAR(24) NOT NULL CHECK (role IN ('FRANCHISEE','COURSE_INSTRUCTOR','FRANCHISOR')),
  signer_id INT NULL,
  sign_order INT NOT NULL DEFAULT 1,
  signed_at TIMESTAMPTZ NULL,
  signature_path VARCHAR(512) NULL,
  signature_method VARCHAR(16) NULL CHECK (signature_method IS NULL OR signature_method IN ('drawn','typed')),
  consent_version VARCHAR(32) NULL,
  ip_address VARCHAR(64) NULL,
  user_agent VARCHAR(512) NULL,
  inherited_from_agreement_id INT NULL REFERENCES agreements(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT uq_agreement_signatories_role UNIQUE (agreement_id, role)
);
CREATE INDEX IF NOT EXISTS idx_agreement_signatories_agreement ON agreement_signatories (agreement_id);

-- (g) signatory backfill for existing agreements rows -------------------------------
-- FRANCHISOR facsimile (pre-signed at issuance) for every FRANCHISE/PROGRAM row
INSERT INTO agreement_signatories (agreement_id, role, signer_id, sign_order, signed_at)
SELECT id, 'FRANCHISOR', NULL, 0, "createdAt"
FROM agreements WHERE kind IN ('FRANCHISE','PROGRAM')
ON CONFLICT (agreement_id, role) DO NOTHING;

-- FRANCHISEE row; capture metadata from the latest audit row when present
INSERT INTO agreement_signatories
  (agreement_id, role, signer_id, sign_order, signed_at, signature_path, signature_method, consent_version, ip_address, user_agent)
SELECT a.id, 'FRANCHISEE', a."franchiseeId", 1,
       CASE WHEN a.signed THEN COALESCE(a."franchiseeSignedAt", a."dateOfSigning") END,
       au.signature_path, au.signature_method, au.consent_version, au.ip_address, au.user_agent
FROM agreements a
LEFT JOIN LATERAL (
  SELECT s.signature_path, s.signature_method, s.consent_version, s.ip_address, s.user_agent
  FROM agreement_signature_audit s
  WHERE s.agreement_kind = 'franchisee_agreement' AND s.agreement_id = a.id
  ORDER BY s.signed_at DESC LIMIT 1) au ON true
WHERE a.kind IN ('FRANCHISE','PROGRAM')
ON CONFLICT (agreement_id, role) DO NOTHING;

-- Legacy CI-typed rows on agreements (defensive; 0 rows in current data)
INSERT INTO agreement_signatories (agreement_id, role, signer_id, sign_order, signed_at)
SELECT a.id, 'COURSE_INSTRUCTOR', a."courseInstructorId", 1,
       CASE WHEN a.signed THEN a."dateOfSigning" END
FROM agreements a WHERE a.kind = 'CI' AND a."courseInstructorId" IS NOT NULL
ON CONFLICT (agreement_id, role) DO NOTHING;

INSERT INTO agreement_signatories (agreement_id, role, signer_id, sign_order, signed_at)
SELECT a.id, 'FRANCHISEE', a."franchiseeId", 2,
       CASE WHEN a.signed THEN COALESCE(a."franchiseeSignedAt", a."dateOfSigning") END
FROM agreements a WHERE a.kind = 'CI'
ON CONFLICT (agreement_id, role) DO NOTHING;

-- (h) ci_agreements merge ------------------------------------------------------------
INSERT INTO agreements
  (type, kind, origin, status, "franchiseId", "franchiseeId", "programId", "courseInstructorId",
   title, tenure, terms, metadata, "expiresAt", "activatedAt", "createdAt", "updatedAt")
SELECT 'CI_AGREEMENT', -- legacy NOT NULL column; dropped at the end of this migration
  'CI', 'NEW', c.status, c."franchiseId", c."franchiseeId", c."programId", c."courseInstructorId",
  c.title, c.tenure,
  jsonb_strip_nulls(jsonb_build_object(
    'version', 1,
    'ciShare', c."ciShare",
    'trainingPlan',
      (SELECT jsonb_agg(jsonb_build_object(
          'order', r."receivableOrder", 'label', r.label,
          'levelFrom', r."levelFrom", 'levelTo', r."levelTo",
          'fee', r.fee, 'trainingLevelIds', r."trainingLevelIds")
        ORDER BY r."receivableOrder")
       FROM ci_training_receivables r WHERE r."instructorId" = c."courseInstructorId"))),
  -- ci_agreements.metadata may be SQL NULL or a jsonb 'null' scalar; both become {}
  (CASE WHEN c.metadata IS NULL OR jsonb_typeof(c.metadata) <> 'object'
        THEN '{}'::jsonb ELSE c.metadata END)
    || jsonb_build_object('legacyCiAgreementId', c.id),
  c."expiresAt",
  CASE WHEN c.status IN ('Valid','Suspended','Expired')
       THEN COALESCE(c."dateOfSigning", c."franchiseeSignedAt", c."updatedAt") END,
  c."createdAt", c."updatedAt"
FROM ci_agreements c;

-- signatories for merged CI agreements (join via the metadata legacy id)
INSERT INTO agreement_signatories (agreement_id, role, signer_id, sign_order, signed_at, signature_path)
SELECT a.id, 'COURSE_INSTRUCTOR', c."courseInstructorId", 1,
       CASE WHEN c."ciSigned" THEN COALESCE(c."ciSignedAt", c."dateOfSigning") END,
       CASE WHEN c."ciSigned" THEN ci."ciSignature" END
FROM agreements a
JOIN ci_agreements c ON c.id = (a.metadata->>'legacyCiAgreementId')::int
LEFT JOIN course_instructor ci ON ci.id = c."courseInstructorId"
WHERE a.kind = 'CI' AND a.metadata ? 'legacyCiAgreementId'
ON CONFLICT (agreement_id, role) DO NOTHING;

INSERT INTO agreement_signatories (agreement_id, role, signer_id, sign_order, signed_at, signature_path)
SELECT a.id, 'FRANCHISEE', c."franchiseeId", 2,
       CASE WHEN c."franchiseeSigned" THEN COALESCE(c."franchiseeSignedAt", c."dateOfSigning") END,
       CASE WHEN c."franchiseeSigned" THEN f."franchiseeSignature" END
FROM agreements a
JOIN ci_agreements c ON c.id = (a.metadata->>'legacyCiAgreementId')::int
LEFT JOIN franchisee f ON f.id = c."franchiseeId"
WHERE a.kind = 'CI' AND a.metadata ? 'legacyCiAgreementId'
ON CONFLICT (agreement_id, role) DO NOTHING;

-- (i) CI dedupe: one live CI agreement per instructor (merged rows have newest ids)
WITH ranked AS (
  SELECT id, ROW_NUMBER() OVER (
      PARTITION BY "courseInstructorId"
      ORDER BY "activatedAt" DESC NULLS LAST, id DESC) AS rn
  FROM agreements
  WHERE kind = 'CI' AND status IN ('Approved','Valid','Suspended'))
UPDATE agreements a SET status = 'Superseded'
FROM ranked r WHERE a.id = r.id AND r.rn > 1;

WITH chain AS (
  SELECT id, LEAD(id) OVER (
      PARTITION BY "courseInstructorId"
      ORDER BY "activatedAt" DESC NULLS LAST, id DESC) AS older_id
  FROM agreements
  WHERE kind = 'CI' AND status IN ('Approved','Valid','Suspended','Superseded'))
UPDATE agreements a SET "supersedesId" = c.older_id
FROM chain c WHERE a.id = c.id AND c.older_id IS NOT NULL AND a."supersedesId" IS NULL;

-- Reconciliation gates: merged-row and signatory counts must line up ---------------
DO $$
DECLARE
  ci_src INT; ci_dst INT; sig_missing INT; dup_live INT;
BEGIN
  SELECT count(*) INTO ci_src FROM ci_agreements;
  SELECT count(*) INTO ci_dst FROM agreements WHERE kind = 'CI' AND metadata ? 'legacyCiAgreementId';
  IF ci_src <> ci_dst THEN
    RAISE EXCEPTION 'ci_agreements merge mismatch: % source rows, % merged rows', ci_src, ci_dst;
  END IF;

  SELECT count(*) INTO sig_missing FROM agreements a
  WHERE NOT EXISTS (SELECT 1 FROM agreement_signatories s
                    WHERE s.agreement_id = a.id AND s.sign_order > 0);
  IF sig_missing > 0 THEN
    RAISE EXCEPTION 'agreements without a required signatory row: %', sig_missing;
  END IF;

  SELECT count(*) INTO dup_live FROM (
    SELECT 1 FROM agreements
    WHERE kind IN ('FRANCHISE','PROGRAM') AND status IN ('Approved','Valid','Suspended')
    GROUP BY "franchiseId", COALESCE("programId", -1), kind HAVING count(*) > 1) d;
  IF dup_live > 0 THEN
    RAISE EXCEPTION 'live franchise/program scope duplicates remain after dedupe: %', dup_live;
  END IF;

  SELECT count(*) INTO dup_live FROM (
    SELECT 1 FROM agreements
    WHERE kind = 'CI' AND status IN ('Approved','Valid','Suspended')
    GROUP BY "courseInstructorId" HAVING count(*) > 1) d;
  IF dup_live > 0 THEN
    RAISE EXCEPTION 'live CI agreement duplicates remain after dedupe: %', dup_live;
  END IF;
END $$;

-- (j) finalize: NOT NULLs, drop folded columns, drop ci_agreements -------------------
ALTER TABLE agreements ALTER COLUMN kind SET NOT NULL;
ALTER TABLE agreements ALTER COLUMN origin SET NOT NULL;
ALTER TABLE agreements ALTER COLUMN terms SET NOT NULL;

ALTER TABLE agreements
  DROP COLUMN IF EXISTS type,
  DROP COLUMN IF EXISTS signed,
  DROP COLUMN IF EXISTS "paymentId",
  DROP COLUMN IF EXISTS "franchiseeSignedAt",
  DROP COLUMN IF EXISTS "dateOfSigning",
  DROP COLUMN IF EXISTS "franchiseFee",
  DROP COLUMN IF EXISTS "monthlyFee",
  DROP COLUMN IF EXISTS "materialCost",
  DROP COLUMN IF EXISTS "kitCost",
  DROP COLUMN IF EXISTS royalty,
  DROP COLUMN IF EXISTS "ciShare",
  DROP COLUMN IF EXISTS "franchiseShare",
  DROP COLUMN IF EXISTS "gstFranchiseFee",
  DROP COLUMN IF EXISTS "gstRoyalty",
  DROP COLUMN IF EXISTS "gstMaterialCost",
  DROP COLUMN IF EXISTS installment;

DROP TABLE IF EXISTS ci_agreements;

COMMIT;
