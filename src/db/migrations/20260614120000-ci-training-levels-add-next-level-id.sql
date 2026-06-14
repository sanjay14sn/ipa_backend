-- Mirror levels.nextLevelId on ci_training_levels: a self-referential pointer to
-- the next training level within the same program (ordered by displayOrder).
-- Bare integer (no FK constraint, like levels.nextLevelId); maintained in the
-- app by CITrainingLevelService.recomputeProgramChain.

-- 1. Add the column
ALTER TABLE ci_training_levels ADD COLUMN "nextLevelId" integer NULL;

-- 2. Backfill the chain per program: each level points at the next-higher
--    displayOrder level; the last level in each program stays NULL (terminal).
WITH ordered AS (
  SELECT
    id,
    LEAD(id) OVER (
      PARTITION BY "programId"
      ORDER BY "displayOrder" ASC, id ASC
    ) AS next_id
  FROM ci_training_levels
)
UPDATE ci_training_levels t
SET "nextLevelId" = ordered.next_id
FROM ordered
WHERE t.id = ordered.id;
