# Flow 00: Catalog Publication and Readiness

## Flow Goal

Establish the first clean bounded context in the revamp: `academic-catalog`.

This flow creates the catalog ownership boundary that later flows depend on. It defines how programs are created, published, and retired without coupling downstream modules directly to catalog persistence.

---

## Why This Flow Comes First

No downstream franchise workflow can be designed safely until the set of selectable programs is owned by one context with an explicit lifecycle.

Flow 00 comes first because it establishes:
- the first bounded context in the revamp sequence
- the first lifecycle-driven business events
- the first durable cross-context contract later flows will depend on
- the source-tree and layering pattern the rest of the revamp will follow

---

## Business Outcome

At the end of Flow 00:
- admins can create and edit draft programs
- a draft program can be published when it is structurally valid
- a published program can later be retired
- downstream contexts have a stable event-driven contract for program availability

---

## Trigger

This flow starts when an internal/admin actor performs one of these actions:
- create a new program
- update a draft program
- publish a draft program
- retire a published program

---

## Actors

### Human actors
- platform admin
- academic operations admin

### System actors
- `academic-catalog`
- future downstream subscriber contexts, not yet active in this flow

---

## Participating Contexts

### `academic-catalog`
Role in this flow:
- owns the full catalog write model
- owns publication readiness
- owns publish and retire lifecycle state
- publishes catalog lifecycle events

### Future consumers, not active in this request path
- `franchise-onboarding`
- `starter-kits`
- `students`
- `course-instructor`

They will later consume catalog lifecycle facts without writing catalog state.

---

## Flow Scope

This flow includes:
- creating catalog records
- editing draft catalog structure
- validating publication readiness
- publishing a program
- retiring a program
- emitting durable lifecycle events

This flow does not include:
- franchise application submission
- approvals
- contracts
- credentials
- payments
- franchise activation

---

## Main Aggregate

Primary aggregate root:
- `ProgramAggregate`

The aggregate owns:
- program identity and metadata
- streams
- levels
- stream transitions
- lifecycle status
- pending domain events

---

## Mermaid Context Flowchart

```mermaid
flowchart TD
    Admin[Platform Admin] --> Catalog[academic-catalog]
    Catalog --> Draft[Draft Program]
    Draft --> Check{Publishable?}
    Check -->|yes| Published[Published Program]
    Check -->|no| Draft
    Published --> Event1[academic-catalog.program-published]
    Published --> Retired[Retired Program]
    Retired --> Event2[academic-catalog.program-retired]
```

---

## Mermaid Sequence Diagram

```mermaid
sequenceDiagram
    actor Admin
    participant Controller as AcademicCatalogController
    participant App as PublishProgramService
    participant Repo as IProgramRepository
    participant Outbox as Outbox/Event Publisher

    Admin->>Controller: Publish program
    Controller->>App: publish(programId)
    App->>Repo: findById(programId)
    Repo-->>App: ProgramAggregate
    App->>App: aggregate.publish()
    App->>Repo: update(programAggregate)
    Repo-->>App: updated aggregate
    App->>Outbox: enqueue program-published
    Outbox-->>App: committed
    App-->>Controller: ProgramResponseDto
```

---

## Mermaid State Diagram

```mermaid
stateDiagram-v2
    [*] --> Draft
    Draft --> Published: publish
    Published --> Retired: retire
```

---

## Step-by-Step Sequence

1. An admin creates a new program in `academic-catalog`.
2. The program is persisted in `draft` state.
3. The admin fills in the catalog structure and required metadata.
4. `academic-catalog` validates publication readiness.
5. If valid, the aggregate transitions from `draft` to `published`.
6. The updated aggregate is persisted.
7. `academic-catalog.program-published` is emitted after commit.
8. Later, the admin may retire the published program.
9. The aggregate transitions from `published` to `retired`.
10. The updated aggregate is persisted.
11. `academic-catalog.program-retired` is emitted after commit.

---

## Business Rules In This Flow

- only draft programs can be published
- only published programs can be retired
- catalog availability is derived from explicit lifecycle state
- publication readiness is a domain rule, not a controller rule
- downstream contexts must not write catalog state directly

---

## Expected Domain Events

Required events:
- `academic-catalog.program-published`
- `academic-catalog.program-retired`

These are the only required cross-context events in Flow 00.

Do not introduce child-level or edit-level events here unless a real subscriber appears.

---

## Failure Branches

### Invalid publication attempt
- publication fails
- no state transition to `published`
- no publish event is emitted

### Duplicate publish request
- request is rejected or treated idempotently
- no duplicate publish event is emitted

### Retire on non-published program
- request fails
- no retire event is emitted

### Persistence failure
- no event is emitted
- program state remains unchanged

---

## Idempotency And Consistency Rules

- publish and retire requests must defend against replay
- lifecycle events are emitted only after persistence succeeds
- downstream consumers must deduplicate by `eventId`
- Flow 00 does not require projections yet, but its event contracts must be stable enough for later projections or read models

---

## Architectural Importance Of This Flow

Flow 00 proves the first consistent implementation pattern for the revamp:
- one bounded context owns one write model
- lifecycle is explicit
- business rules sit in the domain/application boundary, not in controllers
- durable business events are published after commit
- downstream use comes through contracts rather than table sharing

---

## Canonical Context Docs Touched

This flow creates or locks:
- `contexts/academic-catalog.context.md`

No other canonical context must become implementation-active in Flow 00.

---

## Future Flows Enabled By This One

- `01-franchise-application-submission`
- later starter-kit selection
- later student and instructor flows that need stable program availability

---

## Acceptance Criteria

Flow 00 is documented correctly when:
- `academic-catalog` is clearly the owner of program availability
- the `draft -> published -> retired` lifecycle is explicit
- publish and retire events are fixed and durable
- repository and schema contracts are explicit enough to implement
- no downstream context is given write access to catalog storage

---

## Out Of Scope For This Flow

- application intake
- approval workflows
- credentials
- payments
- activation
- notifications
