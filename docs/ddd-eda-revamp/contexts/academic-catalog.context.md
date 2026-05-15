# academic-catalog Bounded Context

## 1. Purpose

`academic-catalog` owns the academic offering structure that downstream flows depend on.

It is the single source of truth for:
- programs
- streams
- levels
- CI training levels
- CI training packages
- stream transitions
- whether a program is available for new downstream use

This context exists so later flows can depend on stable catalog facts without writing directly into catalog storage.

Target location:

```text
src/modules/academic-catalog/
```

---

## 2. Responsibilities

`academic-catalog` is responsible for:
- creating and maintaining programs
- creating and maintaining streams under a program
- creating and maintaining levels under a stream
- creating and maintaining CI training levels under a program
- creating and maintaining CI training packages under a program
- mapping CI training levels to the student levels they validate
- defining stream transition rules
- validating publication readiness
- transitioning programs through `draft`, `published`, and `retired`
- publishing catalog lifecycle events consumed by downstream contexts
- exposing thin internal/admin APIs for catalog management
- exposing documented read-only catalog facts that downstream contexts may consume without gaining catalog write ownership

Only `academic-catalog` may:
- mutate catalog lifecycle state
- define stream/level structure
- define CI training level structure and marks policy
- define CI training level to student-level eligibility mapping
- define CI training package structure
- publish `academic-catalog.program-published`
- publish `academic-catalog.program-retired`

---

## 3. Out of Scope

The following are out of scope for `academic-catalog`:
- franchise application submission
- admin approval of applications
- agreement creation or signing
- credential issuance
- payment initiation or capture
- training package purchase or entitlement
- franchise activation
- notifications
- student, instructor, or starter-kit workflow ownership
- inventory template ownership

Downstream contexts may consume catalog facts, but they must not become catalog writers.

---

## 4. Ubiquitous Language

### Program
A business offering that may become selectable in downstream flows.

### Draft Program
A program that is still being prepared and is not selectable.

### Published Program
A program that passed catalog validation and is now available for new downstream use.

### Retired Program
A previously published program that is no longer available for new downstream use.

### Stream
A structured path inside a program.

### Level
An ordered stage inside a stream.

### CI Training Level
A program-scoped instructor-training stage with fee, duration, theory/practical marks policy, and a mapping to the student levels it validates.

### CI Training Level Student-Level Mapping
The catalog-owned relationship between one CI Training Level and one or more student Levels. A CI Training Level may validate multiple student Levels, including levels from different streams, such as Level 1 from Stream 1 and Level 1 from Stream 2.

### CI Training Package
A program-scoped purchasable package containing a contiguous ordered range of CI Training Levels, not student Levels directly. A package must contain at least three CI Training Levels. For a thirteen-level program, the default packaging is CI Training Levels 1-3, 4-6, 7-9, and 10-13. The package has its own payable package fee; level fees are base/default values used for guidance.

### Stream Transition
A rule describing movement from one stream to another within the same program.

### Publication Readiness
The set of business rules that determine whether a draft program may be published.

---

## 5. Aggregate Roots and Entities

### Aggregate Root

#### `ProgramAggregate`
This is the primary aggregate root for the context.

It owns:
- program identity
- program metadata
- lifecycle status
- child stream structure
- child level structure
- stream transition rules
- pending domain events

### Child Entities

#### `StreamEntity`
Represents one stream inside a program.

#### `LevelEntity`
Represents one level inside a stream.

#### `StreamTransitionEntity`
Represents one transition rule between streams.

### Aggregate rules

- lifecycle transitions are decided by `ProgramAggregate`
- child records are mutated through the aggregate boundary
- publication readiness is checked before `draft -> published`
- the aggregate collects domain events through `pullDomainEvents()`

---

## 6. Value Objects

### `ProgramStatus`
Encapsulates:
- `draft`
- `published`
- `retired`

### `ProgramCode`
Encapsulates the stable business identifier for a program.

### Optional value objects when implementation benefits from them
- `AgeRange`
- `MarksPolicy`
- `DisplayOrder`

The file structure should reserve room for these, but the implementation does not need to force every primitive into its own type before the behavior requires it.

---

## 7. Domain Events Published

### `academic-catalog.program-published`
Published when a program transitions from `draft` to `published`.

Minimum payload:
- `eventId`
- `correlationId`
- `occurredAt`
- `programId`
- `programCode`
- `programName`
- `status`
- `publishedAt`

### `academic-catalog.program-retired`
Published when a program transitions from `published` to `retired`.

Minimum payload:
- `eventId`
- `correlationId`
- `occurredAt`
- `programId`
- `programCode`
- `programName`
- `status`
- `retiredAt`

Both events are durable business contracts because downstream flows depend on them.

---

## 8. Domain Events Subscribed

For the current documented flow set:
- none

`academic-catalog` is an upstream source context, not a subscriber, in Flows 00-03.

---

## 9. State Model

### Primary state owner
- `ProgramAggregate`

### States
- `draft`
- `published`
- `retired`

### Allowed transitions
- `draft -> published`
- `published -> retired`

### Disallowed transitions
- `draft -> retired`
- `published -> draft`
- `retired -> published`

### State meanings

#### `draft`
- editable
- not selectable downstream

#### `published`
- validated
- available for downstream selection

#### `retired`
- historically valid
- unavailable for new downstream selection

`status` is the source of truth for availability.

---

## 10. Repository Interfaces

All repository interfaces live in:

```text
src/modules/academic-catalog/domain/interfaces/
```

### `IProgramRepository`

```ts
export interface IProgramRepository {
  findById(id: string | number): Promise<ProgramAggregate | null>;
  findByCode(code: string): Promise<ProgramAggregate | null>;
  create(program: ProgramAggregate): Promise<ProgramAggregate>;
  update(program: ProgramAggregate): Promise<ProgramAggregate>;
}
```

This aggregate-oriented contract is the required public repository surface for Flow 00.

Optional later expansions:
- internal query methods for admin reads
- child-specific repository splits if the model earns them
- documented read-only level and program summary access used by downstream contexts such as `inventory-management`

Repository rules:
- do not leak ORM rows outside infrastructure
- do not emit events from repositories
- do not make downstream contexts depend on catalog repositories

---

## 11. Application Services

All application services live in:

```text
src/modules/academic-catalog/application/services/
```

Required service set:
- `create-program.service.ts`
- `update-program.service.ts`
- `publish-program.service.ts`
- `retire-program.service.ts`
- `manage-program-structure.service.ts`

Likely later service set:
- `get-level-summary.service.ts`
- `get-program-summary.service.ts`

Service rules:
- orchestrate use cases
- load and save through `IProgramRepository`
- perform publication/retirement only after domain checks
- publish domain events only after persistence succeeds

---

## 12. DTOs

All DTOs live in:

```text
src/modules/academic-catalog/application/dto/
```

Required DTOs:
- `create-program.dto.ts`
- `update-program.dto.ts`
- `publish-program.dto.ts`
- `retire-program.dto.ts`
- `program-response.dto.ts`
- `program-summary-response.dto.ts`

Optional later DTOs:
- stream and level management DTOs if the HTTP surface exposes them separately

DTO rules:
- validate transport shape
- do not decide publication readiness
- do not contain persistence logic

---

## 13. Controller Contract

Controllers live in:

```text
src/modules/academic-catalog/controllers/
```

Auth-split controller files used by the current implementation:
- `public.controller.ts`: public catalog reads
- `admin-auth.controller.ts`: admin catalog mutations
- `both-auth.controller.ts`: shared authenticated stream and level reads

Controller rules:
- create only the auth surfaces the current flow actually needs
- keep catalog HTTP routes inside the owning context
- controllers must stay thin and delegate business rules to application services
- controllers must not decide publishability, query ORM models directly, or emit events directly

---
## 14. Persistence Models

All persistence models live in:

```text
src/modules/academic-catalog/infrastructure/persistence/
```

Required models:
- `program.model.ts`
- `stream.model.ts`
- `level.model.ts`
- `ci-training-level.model.ts`
- `stream-transition.model.ts`

Target tables:
- `programs`
- `streams`
- `levels`
- `ci_training_levels`
- `stream_transitions`

Persistence rules:
- `programs.status` is explicit
- child tables stay scoped through program or stream relationships
- outbox persistence is required for `program-published` and `program-retired`

---

## 15. Mappers

All mappers live in:

```text
src/modules/academic-catalog/infrastructure/mappers/
```

Required mapper:
- `program.mapper.ts`

Optional later mappers:
- `stream.mapper.ts`
- `level.mapper.ts`
- `stream-transition.mapper.ts`

Mapper rules:
- pure transformations only
- no DB calls
- no event logic

---

## 16. Validators

All validators live in:

```text
src/modules/academic-catalog/domain/validators/
```

Required validator:
- `program.validator.ts`

Responsibilities:
- publication readiness checks
- stream/level/transition consistency checks
- aggregate-wide invariants that do not fit cleanly in one entity

---

## 17. Errors

Context errors live in:

```text
src/modules/academic-catalog/academic-catalog.errors.ts
```

Required errors:
- `ProgramNotFoundError`
- `DuplicateProgramCodeError`
- `ProgramNotPublishableError`
- `ProgramAlreadyPublishedError`
- `ProgramAlreadyRetiredError`
- `InvalidCatalogStructureError`

---

## 18. Required Source Tree

```text
src/modules/academic-catalog/
├── application/
│   ├── dto/
│   └── services/
├── controllers/
│   ├── public.controller.ts
│   ├── admin-auth.controller.ts
│   └── both-auth.controller.ts
├── domain/
│   ├── entities/
│   ├── value-objects/
│   ├── interfaces/
│   ├── events/
│   └── validators/
├── infrastructure/
│   ├── persistence/
│   ├── repositories/
│   └── mappers/
├── academic-catalog.module.ts
└── academic-catalog.errors.ts
```

Only add the controller files, DTOs, services, or child helpers the documented flows currently need. New work must stay inside this context and must not move into `src/contexts`, `src/modules/commerce`, or `src/modules/operations`.

---

## 19. File-by-File Responsibilities

- `program.aggregate.ts`: lifecycle rules, domain event collection, and aggregate-level mutation entry point
- `program.validator.ts`: publication readiness and structural validation
- `i-program.repository.ts`: aggregate persistence contract
- `publish-program.service.ts`: publish orchestration and durable event handoff
- `retire-program.service.ts`: retirement orchestration and durable event handoff
- `controllers/public.controller.ts`: public catalog program reads
- `controllers/admin-auth.controller.ts`: admin catalog mutations
- `controllers/both-auth.controller.ts`: shared authenticated stream and level reads
- `academic-catalog.module.ts`: Nest wiring only

---

## 20. Related Flows

- `00-catalog-publication-and-readiness`
- `04-inventory-catalog-and-stock-foundation`
- `01-franchise-application-submission`
- later activation, student, instructor, and starter-kit flows

---

## 21. Anti-Patterns Forbidden

- letting another context write catalog tables
- exposing catalog repositories as shared cross-context dependencies
- hiding lifecycle truth outside `status`
- placing publication rules in controllers or DTOs
- publishing lifecycle events before persistence succeeds
- splitting child repositories only to satisfy a pattern before the model needs them
- adding root-level controller files or new catalog behavior outside `src/modules/academic-catalog/`
