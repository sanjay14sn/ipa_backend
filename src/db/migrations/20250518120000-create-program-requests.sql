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

-- Prevent duplicate live requests for the same (franchise, program) pair.
-- Allows re-request after rejection/cancellation.
CREATE UNIQUE INDEX IF NOT EXISTS uq_program_requests_active
  ON program_requests ("franchiseId", "programId")
  WHERE status IN ('Requested', 'TermsSet', 'PendingSignature', 'Active');

-- Support queries by franchisee (list for franchisee portal)
CREATE INDEX IF NOT EXISTS idx_program_requests_franchisee
  ON program_requests ("franchiseeId");

-- Support lookup by agreementId (used in AgreementSignedListener)
CREATE INDEX IF NOT EXISTS idx_program_requests_agreement
  ON program_requests ("agreementId")
  WHERE "agreementId" IS NOT NULL;
