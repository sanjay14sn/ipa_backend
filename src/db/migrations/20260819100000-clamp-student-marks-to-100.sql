-- Migration: 20260819100000-clamp-student-marks-to-100
-- Student marks are on a fixed 0–100 scale (every level's totalMarks is 100),
-- but the API historically accepted unbounded values, so some rows were
-- entered above 100. Clamp them to 100. DTO validation (Min 0 / Max 100) now
-- prevents new out-of-range writes.
-- Deliberately does NOT touch ci_training.marks — that column can hold
-- combined theory + practical marks whose total is not fixed at 100.

BEGIN;

UPDATE student_level_certificates
SET marks = 100
WHERE marks > 100;

UPDATE student_level_progressions
SET marks = 100
WHERE marks > 100;

COMMIT;
