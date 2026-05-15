# Flow 11 Context Delta: academic-catalog

## Action

- `Read-only reference`

---

## Role Of The Context In This Flow

`academic-catalog` provides program and level catalog data consumed by `students` and `certification`. No new write operations are added to `academic-catalog` in Flow 11.

`students` uses `LevelService` and `StreamService` (from `academic-catalog`) for level promotion logic — finding the next level in a stream and resolving cross-stream transitions.

`certification` uses the program identity on the certificate record to look up the active certificate template. It does not query `academic-catalog` directly.

---

## Events Published And Subscribed In This Flow

### Published
- none

### Subscribed
- none

---

## Repository Impact

No new repository methods are required in `academic-catalog` for Flow 11.

Existing methods consumed by `students`:
- `LevelService.levelFindById(levelId)` — load current level for promotion
- `LevelService.levelFindNextInStream(streamId, displayOrder)` — find next level in stream
- `LevelService.findLevelByStreamProgramDisplayOrder(streamId, programId, displayOrder)` — find transition target level
- `StreamService.findTransitionForProgramFromStream(programId, streamId)` — find cross-stream transition rule

---

## Out Of Scope

- new catalog entities
- CI Training Level definitions (owned by `ci-training`, Flow 10)
- certificate template storage (owned by `certification`)

---

## Acceptance Criteria

`academic-catalog` is correctly specified for Flow 11 when:
- `LevelService` and `StreamService` methods required for level promotion remain available and unchanged
- no new tables, columns, or API endpoints are added to `academic-catalog` by this flow
