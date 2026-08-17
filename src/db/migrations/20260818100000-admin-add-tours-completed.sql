-- Migration: 20260818100000-admin-add-tours-completed
-- Per-admin guided-tour completion state:
-- { "<tourKey>": { "version": number, "completedAt": "<ISO string>" } }.
-- Default {} = no tours completed yet.

ALTER TABLE admin
  ADD COLUMN IF NOT EXISTS "toursCompleted" JSONB NOT NULL DEFAULT '{}'::jsonb;
