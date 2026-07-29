-- Migration: 20260729100000-auth-drop-refresh-token-columns
-- Auth revamp (docs/auth-revamp/): the access+refresh dual-token system is
-- replaced by single session tokens with server-side (Redis) liveness records.
-- The per-user bcrypt-hashed refresh-token column is dead — nothing reads or
-- writes it after this release.

BEGIN;

ALTER TABLE "admin"
  DROP COLUMN IF EXISTS "refreshToken";

ALTER TABLE franchisee
  DROP COLUMN IF EXISTS "refreshToken";

ALTER TABLE course_instructor
  DROP COLUMN IF EXISTS "refreshToken";

COMMIT;
