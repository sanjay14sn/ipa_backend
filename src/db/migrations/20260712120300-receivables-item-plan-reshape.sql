-- Migration: 20260712120300-receivables-item-plan-reshape
-- Partner-flow revamp step 5a: receivables become the single money-owed subsystem.
-- Items gain metadata + the training-fee/renewal-fee kinds + a cancelled status;
-- the deprecated `amount` mirror of principalAmount is dropped. Plans gain a
-- scheduleMode (anchored = date-driven EMI, sequential = CI training unlock) and
-- the frozen/closed standings (agreement-lifecycle coupling). Item statuses and
-- plan standings keep their existing lowercase vocabulary (scope decision) and
-- gain CHECK constraints here.

BEGIN;

-- items
ALTER TABLE receivable_items ADD COLUMN IF NOT EXISTS metadata JSONB;
ALTER TABLE receivable_items DROP COLUMN IF EXISTS amount;

ALTER TABLE receivable_items DROP CONSTRAINT IF EXISTS chk_receivable_items_kind;
ALTER TABLE receivable_items ADD CONSTRAINT chk_receivable_items_kind
  CHECK (kind IN ('down-payment','installment','training-fee','renewal-fee'));

ALTER TABLE receivable_items DROP CONSTRAINT IF EXISTS chk_receivable_items_status;
ALTER TABLE receivable_items ADD CONSTRAINT chk_receivable_items_status
  CHECK (status IN ('scheduled','due','paid','overdue','waived','cancelled'));

-- plans
ALTER TABLE receivable_plans ADD COLUMN IF NOT EXISTS "scheduleMode" VARCHAR(16) NOT NULL DEFAULT 'anchored';
ALTER TABLE receivable_plans DROP CONSTRAINT IF EXISTS chk_receivable_plans_schedule_mode;
ALTER TABLE receivable_plans ADD CONSTRAINT chk_receivable_plans_schedule_mode
  CHECK ("scheduleMode" IN ('anchored','sequential'));

ALTER TABLE receivable_plans DROP CONSTRAINT IF EXISTS chk_receivable_plans_standing;
ALTER TABLE receivable_plans ADD CONSTRAINT chk_receivable_plans_standing
  CHECK (standing IN ('awaiting-initial-payment','current','grace','on-hold','completed','frozen','closed'));

COMMIT;
