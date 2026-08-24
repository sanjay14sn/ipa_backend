-- Add venue and eligibility fields to competitions table
ALTER TABLE "competitions" ADD COLUMN "venue" VARCHAR(255);
ALTER TABLE "competitions" ADD COLUMN "eligibility" JSONB DEFAULT '[]'::jsonb;
