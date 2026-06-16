-- Migration: 20260616120100-agreement-add-content-template
-- Associates each agreement with the immutable program-template VERSION its
-- legal document is rendered from (locked at creation). The document is
-- resolved on read from this version's content + the agreement's frozen terms,
-- so there is NO per-agreement content copy, and template versions are
-- append-only (the linked version never changes after issue).

ALTER TABLE agreements
  ADD COLUMN IF NOT EXISTS "contentTemplateId" INTEGER NULL
    REFERENCES program_agreement_template(id);
