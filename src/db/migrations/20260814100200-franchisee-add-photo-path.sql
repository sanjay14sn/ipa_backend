-- Migration: 20260814100200-franchisee-add-photo-path
-- Stores the uploads/-relative path of the franchisee's profile photo
-- (profile-photos/franchisees/<id>-<random>.<ext>). Filenames carry a
-- crypto-random suffix so /uploads paths are not guessable from the
-- franchisee id alone. NULL = no photo (UI renders an initials monogram).

ALTER TABLE franchisee
  ADD COLUMN IF NOT EXISTS "photoPath" VARCHAR(512) NULL;
