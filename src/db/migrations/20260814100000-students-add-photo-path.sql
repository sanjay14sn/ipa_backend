-- Migration: 20260814100000-students-add-photo-path
-- Stores the uploads/-relative path of the student's profile photo
-- (profile-photos/students/<id>-<random>.<ext>). Filenames carry a
-- crypto-random suffix so /uploads paths are not guessable from the
-- student id alone. NULL = no photo (UI renders an initials monogram).

ALTER TABLE students
  ADD COLUMN IF NOT EXISTS "photoPath" VARCHAR(512) NULL;
