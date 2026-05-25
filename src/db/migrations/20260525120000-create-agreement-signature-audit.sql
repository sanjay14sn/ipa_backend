-- Migration: 20260525120000-create-agreement-signature-audit
-- Tamper-evident audit trail for every agreement signing event. One row per
-- signing ceremony (franchisee or course-instructor). Used to satisfy ESIGN /
-- UETA / eIDAS defensibility for the four pillars: Intent, Consent,
-- Attribution, Integrity.

CREATE TABLE IF NOT EXISTS agreement_signature_audit (
  id                  SERIAL PRIMARY KEY,
  agreement_kind      VARCHAR(32)  NOT NULL,        -- 'franchisee_agreement' | 'ci_agreement'
  agreement_id        INTEGER      NOT NULL,
  signer_kind         VARCHAR(32)  NOT NULL,        -- 'franchisee' | 'course_instructor'
  signer_id           INTEGER      NOT NULL,
  signature_path      VARCHAR(255) NOT NULL,        -- e.g. agreement-signatures/<file>.svg
  signature_method    VARCHAR(16)  NULL,            -- 'drawn' | 'typed' | NULL (legacy 'use-existing')
  consent_version     VARCHAR(32)  NULL,
  ip_address          VARCHAR(64)  NULL,
  user_agent          VARCHAR(512) NULL,
  document_hash_before CHAR(64)    NULL,            -- SHA-256 hex of agreement payload pre-sign
  document_hash_after  CHAR(64)    NULL,            -- SHA-256 hex of rendered signed PDF
  signed_at           TIMESTAMPTZ  NOT NULL DEFAULT NOW(),
  created_at          TIMESTAMPTZ  NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_agreement_signature_audit_lookup
  ON agreement_signature_audit (agreement_kind, agreement_id);
