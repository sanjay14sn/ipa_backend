-- Migration: 20260611200000-backfill-stream-certifications
-- Stream certificates shipped after many students had already completed
-- streams; the auto-issue trigger only fires on NEW level-cert approvals.
-- Backfill one PENDING row per (student, stream) where the student holds an
-- ISSUED certificate for the stream's last level. Admins issue them from the
-- Stream Completion Certificates table once a stream template exists.
--
-- A level is "last in its stream" when nextLevelId is NULL or points into a
-- different stream (cross-stream transition).

-- Safety net first: the unique index the model declares (sync creates it on
-- boot, but the backfill's ON CONFLICT needs it present now).
CREATE UNIQUE INDEX IF NOT EXISTS uq_ssc_student_stream
  ON student_stream_certifications ("studentId", "streamId");

INSERT INTO student_stream_certifications
  ("studentId", "streamId", "programId", "franchiseId",
   "certificateStatus", "certificateDispatchStatus",
   "createdBy", "createdAt", "updatedAt")
SELECT DISTINCT ON (slp."studentId", l."streamId")
  slp."studentId",
  l."streamId",
  l."programId",
  s."franchiseId",
  'PENDING',
  'NOT_DISPATCHED',
  slp."createdBy",
  NOW(),
  NOW()
FROM student_level_progressions slp
JOIN levels l   ON l.id = slp."levelId"
LEFT JOIN levels nl ON nl.id = l."nextLevelId"
JOIN students s ON s.id = slp."studentId"
WHERE slp."certificateStatus" = 'ISSUED'
  AND (l."nextLevelId" IS NULL OR nl."streamId" IS DISTINCT FROM l."streamId")
ORDER BY slp."studentId", l."streamId", slp."certificateIssuedAt" DESC NULLS LAST
ON CONFLICT ("studentId", "streamId") DO NOTHING;
