-- Typed adjustment reasons (docs/inventory-movement-history/03-adjustment-reason-types.md).
-- `reasonType` replaces free text as the required classification; `reason`
-- becomes optional details (still required for OTHER, enforced in the domain).
-- Existing rows are classified OTHER with their original text preserved.
ALTER TABLE stock_adjustments ADD COLUMN IF NOT EXISTS "reasonType" VARCHAR(40);

UPDATE stock_adjustments SET "reasonType" = 'OTHER' WHERE "reasonType" IS NULL;

ALTER TABLE stock_adjustments ALTER COLUMN "reasonType" SET NOT NULL;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'chk_stock_adjustments_reason_type'
  ) THEN
    ALTER TABLE stock_adjustments
      ADD CONSTRAINT chk_stock_adjustments_reason_type CHECK ("reasonType" IN (
        'CYCLE_COUNT_CORRECTION',
        'DATA_ENTRY_CORRECTION',
        'OPENING_STOCK',
        'PURCHASE_WITHOUT_PO',
        'RETURN_FROM_FRANCHISEE',
        'DAMAGED',
        'EXPIRED_OR_OBSOLETE',
        'LOST_OR_STOLEN',
        'RETURN_TO_SUPPLIER',
        'INTERNAL_USE',
        'SAMPLE_OR_DEMO',
        'OTHER'
      ));
  END IF;
END $$;

ALTER TABLE stock_adjustments ALTER COLUMN reason DROP NOT NULL;
