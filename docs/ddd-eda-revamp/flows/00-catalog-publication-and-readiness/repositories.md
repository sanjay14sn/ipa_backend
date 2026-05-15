# Flow 00 Repositories: Catalog Publication and Readiness

## Purpose

This document defines the repository surface Flow 00 actually needs.

Flow 00 intentionally starts with an aggregate-oriented repository contract rather than forcing one public repository per child record.

---

## Participating Contexts

Active in this flow:
- `academic-catalog`

No downstream context repository is part of Flow 00.

---

## Repository Design Principle

`ProgramAggregate` is the mutation boundary for the flow.

The public repository contract should support:
- creating draft programs
- loading the aggregate for lifecycle transitions
- saving the aggregate after publish or retire
- checking program-code uniqueness

It should not force:
- generic CRUD
- child-record repositories as public contracts
- extra read methods not yet needed by the flow

---

## Required Public Repository Interface

### `IProgramRepository`

Expected file:

```text
src/modules/academic-catalog/domain/interfaces/i-program.repository.ts
```

Required contract:

```ts
export interface IProgramRepository {
  findById(id: string | number): Promise<ProgramAggregate | null>;
  findByCode(code: string): Promise<ProgramAggregate | null>;
  create(program: ProgramAggregate): Promise<ProgramAggregate>;
  update(program: ProgramAggregate): Promise<ProgramAggregate>;
}
```

### Why each method exists

- `findById`
  Loads the aggregate for publish and retire transitions.

- `findByCode`
  Supports business uniqueness checks on program code.

- `create`
  Persists a new draft program.

- `update`
  Persists aggregate changes after publish or retire.

---

## Internal Persistence Split Guidance

The implementation may internally persist:
- `programs`
- `streams`
- `levels`
- `stream_transitions`

But Flow 00 does not require separate public domain interfaces for those records.

If the implementation later needs internal helpers for child persistence, keep them inside infrastructure unless they become true domain-level contracts.

---

## Aggregate Persistence Strategy

`IProgramRepository.findById(...)` must reconstruct the aggregate from:
- the program root row
- related stream rows
- related level rows
- related stream-transition rows

That reconstruction belongs in infrastructure and mappers, not in controllers or DTOs.

---

## Required Implementation Files

```text
src/modules/academic-catalog/infrastructure/repositories/program.repository.ts
src/modules/academic-catalog/infrastructure/persistence/program.model.ts
src/modules/academic-catalog/infrastructure/mappers/program.mapper.ts
```

Optional later implementation files:
- `stream.mapper.ts`
- `level.mapper.ts`
- `stream-transition.mapper.ts`

---

## Application Services Depending On This Contract

- `create-program.service.ts`
- `update-program.service.ts`
- `publish-program.service.ts`
- `retire-program.service.ts`
- `manage-program-structure.service.ts`

These services may:
- load aggregates
- invoke domain logic
- save aggregates
- publish events after persistence

They must not:
- write raw ORM queries directly
- publish events before save succeeds

---

## Query Versus Mutation Distinction

### Mutation methods
- `create`
- `update`

### Query methods
- `findById`
- `findByCode`

If admin list or search reads become real requirements, add them later as flow-earned contracts rather than restoring generic `findAll()` by convention.

---

## Guardrails

- do not expose catalog repositories to downstream contexts
- do not publish events from repositories
- do not add child-specific public repos just to satisfy a pattern
- do not leak ORM models outside infrastructure
