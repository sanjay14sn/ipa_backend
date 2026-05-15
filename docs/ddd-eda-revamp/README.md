# IPA DDD + EDA Revamp Documentation Contract

## Purpose

This documentation set is the source of truth for the revamp target architecture.

Its job is not only to describe business flows. It also exists to enforce:
- consistent bounded-context ownership
- a consistent folder structure across new modules
- a consistent use of events, repositories, DTOs, and persistence boundaries
- enough implementation detail that new work does not drift from flow to flow

These docs should be elaborate enough to guide implementation, but they should still keep interfaces tied to real business behavior rather than generic CRUD habit.

---

## Core Philosophy

Every new feature must belong to exactly one bounded context under `src/modules/<context-name>/`.

That owning context:
- owns the HTTP surface it exposes
- owns its application, domain, and infrastructure code
- owns its persistence changes
- owns its business rules
- does not write another context's tables
- does not import another context's ORM models
- does not hide cross-context writes behind shared service shortcuts

Migration-only structures:
- `src/contexts/` is transitional and will be retired
- `src/modules/commerce/` and `src/modules/operations/` are migration shells and must not receive new feature ownership

### Cross-context interaction rule

Use events for:
- cross-context writes
- downstream workflow handoffs
- autonomous side effects
- asynchronous reactions that should stay decoupled from the request path

An explicit read-only query port is allowed when:
- the interaction is read-only
- the read is cheaper and clearer than maintaining a projection
- the port is documented in the relevant flow and context docs
- the port does not become a hidden shared write dependency

### Dependency direction

Dependencies should point inward:
- controller/interface layer depends on application
- application depends on domain contracts
- infrastructure implements domain/application needs
- domain does not import NestJS or ORM types

---

## Feature Ownership Rule

Every new feature must:
- name exactly one owning bounded context
- be implemented only inside `src/modules/<context-name>/`
- keep controllers inside that context under `controllers/`
- split controllers only by the auth surfaces the feature actually needs: `public`, `admin-auth`, `franchisee-auth`, `both-auth`
- use events for cross-context writes and handoffs, and documented read-only ports for synchronous cross-context reads
- keep the implementation as small as the flow allows; do not add extra layers, listeners, events, facades, or files unless the current flow clearly requires them

---

## Target Code Structure

All new business modules and all new feature work must live under:

```text
src/modules/<context-name>/
```

Standard target structure:

```text
src/modules/<context-name>/
├── application/
│   ├── dto/
│   ├── services/
│   └── listeners/
├── controllers/
│   ├── public.controller.ts
│   ├── admin-auth.controller.ts
│   ├── franchisee-auth.controller.ts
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
│   ├── mappers/
│   └── gateways/
├── <context-name>.module.ts
└── <context-name>.errors.ts
```

Rules:
- use these folder names exactly when the concern exists in the context
- keep controllers in `controllers/`, never at module root
- create only the auth-specific controller files the current feature actually needs
- omit `controllers/` entirely until a real HTTP surface exists
- omit `application/listeners/` until the context actually subscribes to events
- do not invent alternate names for the same concern
- keep the module root files named consistently
- do not add empty layers or placeholder abstractions just because a pattern exists
- keep the implementation simple while preserving bounded-context ownership and folder rigidity
- do not collapse cross-layer responsibilities into one file just because it is faster in the short term

Shared cross-cutting code must stay outside business contexts, for example under `src/shared-kernel/`.

---

## Layer Rules

### Domain Layer

The domain layer may contain:
- aggregates or core records
- entities
- value objects
- repository interfaces
- domain events
- validators

The domain layer must not import:
- `@nestjs/*`
- Sequelize or ORM models
- controllers
- transport DTOs

### Application Layer

The application layer may contain:
- use-case services
- event listener services
- DTOs used to drive the application surface
- read-facade interfaces when a documented read-only cross-context port is required

The application layer:
- orchestrates use cases
- loads and saves through interfaces
- emits or forwards domain events only after persistence succeeds
- does not bury core business rules in controllers or infrastructure

### Infrastructure Layer

The infrastructure layer may contain:
- ORM models
- repository implementations
- mappers
- gateway adapters

The infrastructure layer:
- implements domain/application contracts
- never leaks ORM models outside the infrastructure boundary
- never becomes the owner of business workflow decisions

---

## Event Rules

Events must:
- use dot notation
- be past tense
- be owned by the publishing context
- be published only after persistence succeeds
- carry enough information for real subscribers to act

Durable outbox handling is required for events that other contexts depend on as business contracts.

Observability-only events are optional unless another context or reporting workflow depends on them.

---

## Repository Rules

Repository contracts must live in:

```text
domain/interfaces/
```

Repository implementations must live in:

```text
infrastructure/repositories/
```

Repository rules:
- document only the methods the documented flows actually need
- do not force `destroy`, `findAll`, or generic CRUD by convention
- keep repository contracts tied to real flow behavior
- do not publish events from repositories
- do not leak ORM rows outside infrastructure

One aggregate-oriented repository is preferred when it keeps the model clearer. Split repositories only when the business or persistence model has clearly earned it.

---

## Documentation Model

This documentation set has two required document families.

### 1. Canonical Context Specs

Path:

```text
docs/ddd-eda-revamp/contexts/*.context.md
```

These are long-lived context contracts.

They exist to lock:
- ownership
- state model
- events
- repositories
- source tree
- file responsibilities
- persistence expectations

### 2. Flow Packages

Path:

```text
docs/ddd-eda-revamp/flows/<flow-name>/
```

Flow packages are mandatory for active flows.

They describe:
- the business goal
- the participating contexts
- the event chain or read contracts
- repository needs for the flow
- schema needs for the flow
- what each participating context adds or changes

---

## Required Flow Package Structure

Every active flow folder must contain:

```text
<flow-name>/
├── README.md
├── events.md
├── repositories.md
├── schema.md
├── checklist.md
└── contexts/
    ├── <context-a>.flow.md
    ├── <context-b>.flow.md
    └── ...
```

### `README.md` responsibilities

Must define:
- flow goal
- trigger
- actors
- participating contexts
- diagrams where helpful
- step-by-step happy path
- alternate or failure paths
- acceptance criteria
- what is explicitly out of scope

### `events.md` responsibilities

Must define:
- required events for the flow
- event ownership
- publisher and subscriber expectations
- payload fields
- idempotency notes
- what each event does and does not mean

### `repositories.md` responsibilities

Must define:
- required repository interfaces
- required read-only query ports if any
- exact methods needed by the flow
- why those methods are sufficient
- what is intentionally not required yet

### `schema.md` responsibilities

Must define:
- tables or records introduced or extended by the flow
- ownership of those tables by context
- required fields and constraints
- event payload mapping back to persisted fields where relevant
- outbox requirements where business events are required

### `checklist.md` responsibilities

Must define:
- required docs in the flow package
- participating canonical contexts that must exist or be updated
- locked architectural decisions
- required repository/event/schema decisions
- required tests and review gates

### `contexts/<context>.flow.md` responsibilities

Must define, at minimum:
- `Action`: `Create` or `Update`
- role of the context in the flow
- business logic added or changed by the flow
- events published and subscribed in that flow
- repository or read-port impact
- application-service impact
- persistence impact
- required source-tree or file additions for that flow
- out-of-scope items for the flow

---

## Required Canonical Context Doc Structure

Every canonical context doc must use this section order:

1. Purpose
2. Responsibilities
3. Out of Scope
4. Ubiquitous Language
5. Aggregate Roots and Entities
6. Value Objects
7. Domain Events Published
8. Domain Events Subscribed
9. State Model
10. Repository Interfaces
11. Application Services
12. DTOs
13. Controller Contract
14. Persistence Models
15. Mappers
16. Validators
17. Errors
18. Required Source Tree
19. File-by-File Responsibilities
20. Related Flows
21. Anti-Patterns Forbidden

These sections are required because the context docs are meant to enforce consistent implementation scaffolding across the codebase.

---

## Naming Rules

### Docs
- flow folders: `kebab-case`
- canonical context docs: `<context-name>.context.md`
- flow delta docs: `<context-name>.flow.md`

### Code
- files: `kebab-case`
- classes: `PascalCase`
- TypeScript properties: `camelCase`
- database columns: `snake_case`
- repository interfaces: prefix with `I`
- DTOs: suffix with `Dto`
- validators: suffix with `Validator`
- mappers: suffix with `Mapper`
- listeners: suffix with `Listener`
- errors: suffix with `Error`

---

## Progressive Delivery Rule

The system is still documented flow by flow.

For each active flow:
- the full flow package must exist
- every participating canonical context doc must exist
- event names must align across the flow package and canonical context docs
- repository methods must align across the flow package and canonical context docs
- schema ownership must align across the flow package and canonical context docs

The goal is progressive delivery without architectural drift.

---

## Review Workflow

Review in small batches, not one file at a time.

Recommended workflow:
1. draft or revise the flow package
2. draft or revise the touched canonical context docs
3. review the batch together
4. tighten inconsistencies before implementation

The old strict one-file approval gate is intentionally not restored.

---

## Definition Of Ready Before Implementation

A flow is ready only when:
- the full mandatory flow package exists
- participating canonical context docs exist
- ownership boundaries are clear
- the owning bounded context under `src/modules/<context-name>` is explicit
- controller auth surfaces are explicit when the flow exposes HTTP
- state changes are explicit
- required events and query ports are explicit
- repository contracts are explicit
- schema expectations are explicit
- source-tree and file responsibilities are explicit enough to guide implementation

---

## Active Flow Set

1. `00-catalog-publication-and-readiness`
2. `01-franchise-application-submission`
3. `02-admin-review-and-agreement-approval`
4. `03-credentials-signing-payment-and-activation`
5. `09-recurring-agreement-installments-and-compliance`

Future flows should follow the same contract.
