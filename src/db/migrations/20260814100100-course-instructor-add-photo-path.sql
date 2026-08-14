-- Migration: 20260814100100-course-instructor-add-photo-path
-- Stores the uploads/-relative path of the course instructor's profile photo
-- (profile-photos/course-instructors/<id>-<random>.<ext>). Filenames carry a
-- crypto-random suffix so /uploads paths are not guessable from the
-- instructor id alone. NULL = no photo (UI renders an initials monogram).

ALTER TABLE course_instructor
  ADD COLUMN IF NOT EXISTS "photoPath" VARCHAR(512) NULL;
