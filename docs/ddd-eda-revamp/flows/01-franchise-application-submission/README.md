# Flow 01: Franchise Application Submission

## Flow Goal

Let a prospective franchise applicant submit a franchise application that is stored and ready for later review.

This flow is intentionally about application submission, not user registration.

---

## Why This Flow Comes After Flow 00

Application submission depends on a stable definition of which programs are available for new downstream use.

Flow 00 established:
- catalog ownership in `academic-catalog`
- publish and retire lifecycle events
- the durable availability contract later flows depend on

Flow 01 uses that foundation to establish:
- public application submission
- onboarding-owned program availability validation
- onboarding-owned application snapshots
- asynchronous acknowledgement behavior

---

## Business Outcome

At the end of Flow 01:
- a public applicant can submit an application
- selected programs are validated against onboarding-owned availability data
- the new application is persisted directly in `submitted` state
- acknowledgement work is triggered asynchronously
- no franchisee account is created
- no live franchise is created

---

## Trigger

This flow starts when a prospective franchise applicant submits:
- personal details
- proposed franchise details
- one or more selected programs

---

## Actors

### Human actors
- prospective franchise applicant

### System actors
- `franchise-onboarding`
- `communications`
- `academic-catalog` as the upstream source of availability facts

---

## Participating Contexts

### `franchise-onboarding`
Role in this flow:
- owns the application write model
- validates selected programs
- persists the submitted application
- publishes the core business event

### `communications`
Role in this flow:
- reacts asynchronously after submission
- sends or records acknowledgement delivery
- does not affect submission truth

### `academic-catalog`
Role in this flow:
- is not in the synchronous runtime path
- supplies prior availability facts consumed by onboarding

---

## Flow Scope

This flow includes:
- public application submission
- applicant snapshot capture
- franchise proposal snapshot capture
- selected program snapshot capture
- onboarding-owned program availability validation
- duplicate-open-application checks
- submission event publication
- acknowledgement side effects

This flow does not include:
- save-as-draft applications
- application approval or rejection
- credential issuance
- agreement creation
- payment creation
- franchise activation

---

## Main Aggregate

Primary aggregate root:
- `FranchiseApplicationAggregate`

The aggregate owns:
- application identity and number
- applicant snapshot
- franchise proposal snapshot
- selected program snapshots
- `submitted` lifecycle state
- pending domain events

---

## Mermaid Context Flowchart

```mermaid
flowchart TD
    Applicant[Applicant] --> Onboarding[franchise-onboarding]
    Catalog[academic-catalog events] --> Onboarding
    Onboarding --> Check{Programs valid?}
    Check -->|yes| Submitted[Persist submitted application]
    Submitted --> Event[franchise-onboarding.application-submitted]
    Event --> Comms[communications acknowledgement]
    Check -->|no| Reject[Reject submission]
```

---

## Mermaid Sequence Diagram

```mermaid
sequenceDiagram
    actor Applicant
    participant Controller as FranchiseOnboardingController
    participant App as SubmitFranchiseApplicationService
    participant ReadRepo as IProgramReadModelRepository
    participant Repo as IFranchiseApplicationRepository
    participant Outbox as Outbox/Event Publisher
    participant Comms as CommunicationsListener

    Applicant->>Controller: Submit application
    Controller->>App: submit(dto)
    App->>ReadRepo: findAvailableByIds(programIds)
    ReadRepo-->>App: available programs
    App->>Repo: create(submitted aggregate)
    Repo-->>App: persisted application
    App->>Outbox: enqueue application-submitted
    Outbox-->>Comms: application-submitted
```

---

## Mermaid State Diagram

```mermaid
stateDiagram-v2
    [*] --> Submitted
```

Flow 01 does not introduce a save-draft state.

---

## Step-by-Step Sequence

1. The applicant submits the application request.
2. `franchise-onboarding` validates required applicant and franchise data.
3. `franchise-onboarding` loads onboarding-owned program availability data.
4. Selected programs are validated locally.
5. Duplicate-open-application policy is checked.
6. A new `FranchiseApplicationAggregate` is created directly in `submitted` state.
7. The application and selected program snapshots are persisted.
8. `franchise-onboarding.application-submitted` is emitted after commit.
9. `communications` consumes the event and sends or records acknowledgement delivery.

---

## Business Rules In This Flow

- submission creates an application, not a user account
- selected programs must be validated against onboarding-owned availability data
- the application stores its own snapshot of the chosen program data
- acknowledgement is asynchronous and must not roll back a valid submission
- communications remains a side-effect context in this flow

---

## Expected Domain Events

Required cross-context business event:
- `franchise-onboarding.application-submitted`

Optional observability events owned by `communications`:
- `communications.notification-sent`
- `communications.notification-failed`

These communications events are not required to make Flow 01 implementation-ready.

---

## Failure Branches

### Invalid or unavailable program selection
- submission fails
- no application is created
- no submission event is emitted

### Incomplete submission
- submission fails
- no application is created

### Duplicate open application
- submission fails under the chosen duplicate policy
- no duplicate application is created

### Persistence failure
- no submission event is emitted

### Acknowledgement failure
- the application remains submitted
- failure is isolated to `communications`

---

## Idempotency And Consistency Rules

- replayed submit requests must not create duplicate submitted applications under the chosen idempotency rule
- submission event emission happens only after persistence succeeds
- communications must deduplicate repeated delivery safely
- Flow 01 does not allow synchronous catalog writes during submission

---

## Architectural Importance Of This Flow

Flow 01 establishes the correct business starting point for the franchise lifecycle:
- application first
- approval later
- credentials later
- contracts later
- payment later
- activation later

That separation is essential to prevent the codebase from collapsing application intake, auth creation, payment, and activation into one module.

---

## Canonical Context Docs Touched

This flow creates or updates:
- `contexts/franchise-onboarding.context.md`
- `contexts/communications.context.md`
- `contexts/academic-catalog.context.md`

---

## Future Flows Enabled By This One

- `02-admin-review-and-agreement-approval`
- `03-credentials-signing-payment-and-activation`
- later activation and operational flows

---

## Acceptance Criteria

Flow 01 is documented correctly when:
- `franchise-onboarding` clearly owns application submission
- applications are created directly in `submitted` state
- selected programs are validated through onboarding-owned availability data
- acknowledgement is clearly modeled as an asynchronous side effect
- no account creation is implied anywhere in Flow 01

---

## Out Of Scope For This Flow

- save-as-draft applications
- application approval or rejection
- credential issuance
- agreements
- payments
- franchise activation
