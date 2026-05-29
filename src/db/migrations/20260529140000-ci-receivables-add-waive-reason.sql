-- Migration: 20260529140000-ci-receivables-add-waive-reason
-- Adds waiveReason column to ci_training_receivables for admin audit trail.
-- waivedBy and waivedAt already exist; this adds the missing reason field.

ALTER TABLE ci_training_receivables
  ADD COLUMN IF NOT EXISTS "waiveReason" text;
