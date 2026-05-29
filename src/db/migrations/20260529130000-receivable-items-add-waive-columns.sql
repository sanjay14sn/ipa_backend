-- Migration: 20260529130000-receivable-items-add-waive-columns
-- Adds audit columns for admin waiver actions on receivable items.
-- status column is already a plain STRING so no enum change is needed.

ALTER TABLE receivable_items
  ADD COLUMN IF NOT EXISTS "waivedBy"     integer,
  ADD COLUMN IF NOT EXISTS "waivedAt"     timestamptz,
  ADD COLUMN IF NOT EXISTS "waiveReason"  text;
