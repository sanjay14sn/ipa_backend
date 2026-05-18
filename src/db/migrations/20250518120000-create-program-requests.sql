-- Migration: 20250518120000-create-program-requests
-- Creates the program_requests table.

CREATE TABLE IF NOT EXISTS program_requests (
  id              SERIAL PRIMARY KEY,
  "franchiseId"   VARCHAR NOT NULL REFERENCES franchise(id),
  "programId"     INTEGER NOT NULL REFERENCES program(id),
  "franchiseeId"  INTEGER NOT NULL REFERENCES franchisee(id),
  status          VARCHAR NOT NULL,
  "agreementId"   INTEGER REFERENCES agreements(id),
  "requestedAt"   TIMESTAMPTZ NOT NULL,
  "approvedAt"    TIMESTAMPTZ,
  "activatedAt"   TIMESTAMPTZ,
  "rejectedAt"    TIMESTAMPTZ,
  "rejectionReason" TEXT,
  "cancelledAt"   TIMESTAMPTZ,
  "createdBy"     INTEGER NOT NULL,
  "updatedBy"     INTEGER,
  "createdAt"     TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  "updatedAt"     TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
