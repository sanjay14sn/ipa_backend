-- Migration: 20260818100100-franchisee-add-tours-completed
-- Per-franchisee guided-tour completion state:
-- { "<tourKey>": { "version": number, "completedAt": "<ISO string>" } }.
-- Default {} = no tours completed yet.

ALTER TABLE franchisee
  ADD COLUMN IF NOT EXISTS "toursCompleted" JSONB NOT NULL DEFAULT '{}'::jsonb;
