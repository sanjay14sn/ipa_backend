-- Migration: 20260818100200-course-instructor-add-tours-completed
-- Per-CI guided-tour completion state:
-- { "<tourKey>": { "version": number, "completedAt": "<ISO string>" } }.
-- Default {} = no tours completed yet.

ALTER TABLE course_instructor
  ADD COLUMN IF NOT EXISTS "toursCompleted" JSONB NOT NULL DEFAULT '{}'::jsonb;
