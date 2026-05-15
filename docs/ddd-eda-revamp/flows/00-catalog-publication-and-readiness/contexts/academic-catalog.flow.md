# Flow 00 Context Delta: academic-catalog

## Action

- `Create`

## Role Of The Context In This Flow

`academic-catalog` is the only active context in Flow 00.

It owns:
- program creation
- program structure management
- publication readiness
- publish and retire lifecycle state
- durable catalog lifecycle events

---

## Business Logic Added By This Flow

- create draft programs
- update draft program structure
- publish a structurally valid draft program
- retire a published program

No other context participates in the synchronous business path.

---

## Aggregate Changes Required

Flow 00 establishes:
- `ProgramAggregate`
- `StreamEntity`
- `LevelEntity`
- `StreamTransitionEntity`

The aggregate is the mutation boundary.

---

## Events Published In This Flow

- `academic-catalog.program-published`
- `academic-catalog.program-retired`

## Events Subscribed In This Flow

- none

---

## Repository Impact

Required public repository interface:
- `IProgramRepository`

Required methods:
- `findById`
- `findByCode`
- `create`
- `update`

Child-specific public repositories are not required in Flow 00.

---

## Application-Service Impact

Required service files:
- `create-program.service.ts`
- `update-program.service.ts`
- `publish-program.service.ts`
- `retire-program.service.ts`
- `manage-program-structure.service.ts`

---

## Persistence Impact

Required persistence files:
- `program.model.ts`
- `stream.model.ts`
- `level.model.ts`
- `stream-transition.model.ts`
- `program.repository.ts`
- `program.mapper.ts`

Required durable outbox coverage:
- `program-published`
- `program-retired`

---

## Required Source Tree Additions

```text
src/modules/academic-catalog/
├── application/
├── controllers/
│   └── admin-auth.controller.ts
├── domain/
├── infrastructure/
├── academic-catalog.module.ts
└── academic-catalog.errors.ts
```

Flow 00 only needs the admin controller surface for catalog mutation. If later flows add public or shared authenticated reads, they must be added in the same `controllers/` folder rather than as root-level controller files or in migration shells.

---

## Out Of Scope In This Flow

- downstream projections
- onboarding
- agreements
- credentials
- payments
- activation

---

## Acceptance Criteria For This Context In Flow 00

`academic-catalog` is correctly specified when:
- ownership is unambiguous
- the lifecycle is explicit
- the required events are explicit
- the repository contract is explicit
- the source-tree/file expectations are explicit
