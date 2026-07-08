-- Migration: 20260708120100-outbox-add-relay-columns
-- Outbox relay bookkeeping (Phase A0): attempts counter + next retry time,
-- plus a partial index for the relay's due-row scan.
-- ADD COLUMN IF NOT EXISTS also upgrades dev databases whose table came from
-- sequelize.sync() before these attributes existed (sync never adds columns).

BEGIN;

ALTER TABLE outbox_events
  ADD COLUMN IF NOT EXISTS attempts INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS "nextAttemptAt" TIMESTAMPTZ NULL;

CREATE INDEX IF NOT EXISTS outbox_events_due_idx
  ON outbox_events ("nextAttemptAt", id)
  WHERE status IN ('PENDING','FAILED');

COMMIT;
