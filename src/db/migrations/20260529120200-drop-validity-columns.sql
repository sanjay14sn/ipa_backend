-- Migration: 20260529120200-drop-validity-columns
-- Drop vestigial validFrom/validUntil columns from ci_agreements and agreements
-- (always-null for franchise agreements; replaced by tenure+signing-date→expiresAt for CI).
-- Also drop the course_instructor snapshot columns (validFrom, expiryDate) which
-- were overwritten at approval time but are now meaningless as validity is fully
-- owned by the ci_agreements aggregate.

ALTER TABLE ci_agreements     DROP COLUMN IF EXISTS "validFrom";
ALTER TABLE ci_agreements     DROP COLUMN IF EXISTS "validUntil";

ALTER TABLE course_instructor DROP COLUMN IF EXISTS "validFrom";
ALTER TABLE course_instructor DROP COLUMN IF EXISTS "expiryDate";

ALTER TABLE agreements        DROP COLUMN IF EXISTS "validFrom";
ALTER TABLE agreements        DROP COLUMN IF EXISTS "validUntil";
