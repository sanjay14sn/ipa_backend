-- Migration: 20260708120000-create-outbox-tables
-- outbox_events + event_idempotency_records have existed only via dev
-- sequelize.sync(); prod never runs sync, so this ships the DDL.
-- IF NOT EXISTS makes it a no-op on dev/sync-created databases.

BEGIN;

CREATE TABLE IF NOT EXISTS outbox_events (
  id              SERIAL PRIMARY KEY,
  "eventName"     VARCHAR NOT NULL,
  "aggregateName" VARCHAR NOT NULL,
  "aggregateId"   VARCHAR NOT NULL,
  "correlationId" VARCHAR,
  payload         JSONB NOT NULL,
  status          VARCHAR NOT NULL DEFAULT 'PENDING',
  "failureReason" TEXT,
  "occurredAt"    TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  "publishedAt"   TIMESTAMPTZ,
  "createdAt"     TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS event_idempotency_records (
  id            SERIAL PRIMARY KEY,
  "eventType"   VARCHAR NOT NULL,
  "aggregateId" VARCHAR NOT NULL,
  "processedAt" TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE ("eventType", "aggregateId")
);

COMMIT;
