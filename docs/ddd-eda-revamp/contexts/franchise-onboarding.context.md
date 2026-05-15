# franchise-onboarding Bounded Context

## 1. Purpose

`franchise-onboarding` owns the franchise application write model before any live franchise exists.

It is the single source of truth for:
- public franchise application submission
- applicant snapshot data stored with the application
- franchise proposal snapshot data stored with the application
- selected program snapshots stored with the application
- onboarding-owned program availability data used during submission
- approval and contract-request workflow state through Flow 02

Target location:

```text
src/modules/franchise-onboarding/
```

---

## 2. Responsibilities

`franchise-onboarding` is responsible for:
- accepting public franchise applications
- validating selected programs against onboarding-owned availability data
- preventing duplicate open applications under the chosen business rule
- persisting applications directly in `submitted` state in Flow 01
- recording approval or rejection in Flow 02
- publishing `application-submitted`, `application-approved`, and `contract-requested`
- maintaining onboarding-owned program availability data from catalog events

Only `franchise-onboarding` may:
- create and mutate franchise application state
- decide whether an application is approved or rejected
- publish onboarding business events about submission and approval

---

## 3. Out of Scope

The following are out of scope for `franchise-onboarding`:
- published catalog ownership
- credential issuance
- authentication
- agreement persistence
- payment capture
- live franchise activation
- direct notification delivery

Those belong to other contexts and must not be pulled into onboarding ownership.

---

## 4. Ubiquitous Language

### Franchise Application
The business case submitted by a prospective franchise applicant.

### Applicant Snapshot
The personal details captured and stored with the application.

### Franchise Proposal
The requested franchise details stored with the application.

### Selected Program Snapshot
The chosen program identity and display data copied into the application at submission time.

### Program Read Model
The onboarding-owned local availability view of published and retired programs.

### Submitted Application
An application that passed submission validation and was persisted successfully.

### Approved Application
A submitted application that passed internal admin review.

### Rejected Application
An application that was declined during review.

### Contract Request
The onboarding-to-contracting handoff that carries the approved application and fixed commercial terms.

---

## 5. Aggregate Roots and Entities

### Aggregate Root

#### `FranchiseApplicationAggregate`
This is the primary aggregate root for the context.

It owns:
- application identity
- application number
- applicant snapshot
- franchise proposal snapshot
- selected program snapshots
- lifecycle state
- approval metadata
- pending domain events

### Child Entities

#### `FranchiseApplicationProgramEntity`
Represents one selected program snapshot inside the application.

### Aggregate rules

- submission happens through the aggregate boundary
- selected program snapshots are mutated through the aggregate boundary
- approval or rejection happens through the aggregate boundary
- the aggregate collects domain events through `pullDomainEvents()`

---

## 6. Value Objects

### `ApplicationStatus`
Current locked statuses across Flows 01-02:
- `submitted`
- `approved`
- `rejected`

### `ApplicationNumber`
Encapsulates the business reference for a franchise application.

### `ApplicantSnapshot`
Encapsulates applicant data stored with the application.

### `FranchiseProposal`
Encapsulates proposed franchise details stored with the application.

### `SelectedProgramSnapshot`
Encapsulates one selected program snapshot stored with the application.

---

## 7. Domain Events Published

### `franchise-onboarding.application-submitted`
Published when a new application is persisted in `submitted` state.

Minimum payload:
- `eventId`
- `correlationId`
- `occurredAt`
- `applicationId`
- `applicationNumber`
- `status`
- `submittedAt`
- `applicantFullName`
- `applicantEmail`
- `applicantPhone`
- `franchiseName`
- `city`
- `state`
- `selectedPrograms`

### `franchise-onboarding.application-approved`
Published when a submitted application is approved in Flow 02.

Minimum payload:
- `eventId`
- `correlationId`
- `occurredAt`
- `applicationId`
- `applicationNumber`
- `status`
- `approvedAt`
- `approvedByAdminId`

### `franchise-onboarding.contract-requested`
Published when an approved application has the fixed commercial terms required for draft agreement creation.

Minimum payload:
- `eventId`
- `correlationId`
- `occurredAt`
- `applicationId`
- `applicationNumber`
- approved application summary
- fixed agreement terms fields used by `contracting`

### `franchise-onboarding.application-rejected`
Real alternate-branch event for Flow 02, but secondary to the main approval path.

---

## 8. Domain Events Subscribed

### `academic-catalog.program-published`
Used to create or update onboarding-owned program availability data.

### `academic-catalog.program-retired`
Used to mark onboarding-owned program availability data as unavailable.

No direct catalog write dependency is allowed during submission.

---

## 9. State Model

### Primary state owner
- `FranchiseApplicationAggregate`

### Current locked states
- `submitted`
- `approved`
- `rejected`

### Allowed transitions in the documented flow set
- `submitted -> approved`
- `submitted -> rejected`

### Important note

Flow 01 creates applications directly in `submitted` state.

The docs intentionally do not reintroduce a save-draft lifecycle because that is not part of the documented business flow.

---

## 10. Repository Interfaces

All repository interfaces live in:

```text
src/modules/franchise-onboarding/domain/interfaces/
```

### `IFranchiseApplicationRepository`

```ts
export interface IFranchiseApplicationRepository {
  findById(id: string): Promise<FranchiseApplicationAggregate | null>;
  findByApplicationNumber(
    applicationNumber: string,
  ): Promise<FranchiseApplicationAggregate | null>;
  findOpenDuplicate(criteria: {
    applicantEmail?: string;
    applicantPhone?: string;
  }): Promise<FranchiseApplicationAggregate | null>;
  create(
    application: FranchiseApplicationAggregate,
  ): Promise<FranchiseApplicationAggregate>;
  update(
    application: FranchiseApplicationAggregate,
  ): Promise<FranchiseApplicationAggregate>;
}
```

### `IProgramReadModelRepository`

```ts
export interface IProgramReadModelRepository {
  findAvailableByIds(
    ids: Array<string | number>,
  ): Promise<ProgramReadModel[]>;
  upsert(program: ProgramReadModel): Promise<ProgramReadModel>;
  markUnavailable(
    id: string | number,
    input: { eventId: string; occurredAt: Date },
  ): Promise<void>;
}
```

Repository rules:
- no cross-context write repository dependency
- repositories do not emit events
- the public repository surface stays tied to submission and approval behavior

---

## 11. Application Services

All application services live in:

```text
src/modules/franchise-onboarding/application/services/
```

Required service set:
- `submit-franchise-application.service.ts`
- `approve-franchise-application.service.ts`
- `reject-franchise-application.service.ts`
- `franchise-application-listener.service.ts`

Responsibilities:
- submit service handles Flow 01 submission
- approve service handles Flow 02 approval and contract request handoff
- reject service handles the secondary Flow 02 rejection branch
- listener service maintains program availability data from catalog events

---

## 12. DTOs

All DTOs live in:

```text
src/modules/franchise-onboarding/application/dto/
```

Required DTOs:
- `public-franchise-application.dto.ts`
- `approve-franchise-application.dto.ts`
- `reject-franchise-application.dto.ts`
- `franchise-application-response.dto.ts`
- `franchise-application-summary-response.dto.ts`

DTO rules:
- validate transport shape
- do not create accounts
- do not decide submission readiness or approval inside the DTO

---

## 13. Controller Contract

Controllers live in:

```text
src/modules/franchise-onboarding/controllers/
```

Auth-split controller files used by the current implementation:
- `public.controller.ts`: public franchise application submission surface
- `admin-auth.controller.ts`: admin review and approval surface
- `franchisee-auth.controller.ts`: authenticated franchisee self-service surface when the flow earns it

Controller rules:
- create only the auth surfaces the current flow actually needs
- keep onboarding HTTP routes inside the owning context
- controllers must stay thin and delegate business rules to application services
- controllers must not query ORM models directly, emit events directly, or create franchisee credentials

---
## 14. Persistence Models

All persistence models live in:

```text
src/modules/franchise-onboarding/infrastructure/persistence/
```

Required models:
- `franchise-application.model.ts`
- `franchise-application-program.model.ts`
- `program-read-model.model.ts`

Target tables:
- `franchise_applications`
- `franchise_application_programs`
- `program_read_models`

Persistence rules:
- submission is stored directly as an onboarding-owned business snapshot
- selected programs are copied into onboarding-owned persistence
- approval metadata remains on the application row
- durable outbox entries are required for onboarding business events

---

## 15. Mappers

All mappers live in:

```text
src/modules/franchise-onboarding/infrastructure/mappers/
```

Required mappers:
- `franchise-application.mapper.ts`
- `program-read-model.mapper.ts`

Mapper rules:
- pure transformations only
- no DB calls
- no event logic

---

## 16. Validators

All validators live in:

```text
src/modules/franchise-onboarding/domain/validators/
```

Required validator:
- `franchise-application.validator.ts`

Responsibilities:
- submission completeness
- selected-program presence and availability assumptions
- approval or rejection preconditions

---

## 17. Errors

Context errors live in:

```text
src/modules/franchise-onboarding/franchise-onboarding.errors.ts
```

Required errors:
- `FranchiseApplicationNotFoundError`
- `DuplicateOpenApplicationError`
- `InvalidSelectedProgramError`
- `ApplicationNotSubmittableError`
- `ApplicationNotApprovableError`
- `ApplicationNotRejectableError`

---

## 18. Required Source Tree

```text
src/modules/franchise-onboarding/
├── application/
│   ├── dto/
│   └── services/
├── controllers/
│   ├── public.controller.ts
│   ├── admin-auth.controller.ts
│   └── franchisee-auth.controller.ts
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
├── franchise-onboarding.module.ts
└── franchise-onboarding.errors.ts
```

Only add the controller files, DTOs, services, or listeners the documented flows currently need. New work must stay inside this context and must not move into `src/contexts`, `src/modules/commerce`, or `src/modules/operations`.

---

## 19. File-by-File Responsibilities

- `franchise-application.aggregate.ts`: submission, approval, rejection, and domain event collection
- `franchise-application-program.entity.ts`: selected program snapshot rules
- `i-franchise-application.repository.ts`: application load/save contract
- `i-program-read-model.repository.ts`: onboarding-owned availability data contract
- `application-submitted.event.ts`: immutable Flow 01 submission event contract
- `application-approved.event.ts`: immutable Flow 02 approval event contract
- `contract-requested.event.ts`: immutable onboarding-to-contracting handoff contract
- `application-rejected.event.ts`: immutable rejection event contract
- `franchise-application.validator.ts`: aggregate-wide validation rules
- `submit-franchise-application.service.ts`: submission orchestration
- `approve-franchise-application.service.ts`: approval and contract-request orchestration
- `reject-franchise-application.service.ts`: rejection orchestration
- `franchise-application-listener.service.ts`: catalog event listener for local availability data
- `controllers/public.controller.ts`: public application submission HTTP adapter
- `controllers/admin-auth.controller.ts`: admin review and approval HTTP adapter
- `controllers/franchisee-auth.controller.ts`: authenticated franchisee self-service HTTP adapter when required
- `franchise-onboarding.module.ts`: Nest wiring only

---

## 20. Related Flows

- `01-franchise-application-submission`
- `02-admin-review-and-agreement-approval`
- later credential, payment, and activation handoffs

---

## 21. Anti-Patterns Forbidden

- treating submission as user registration
- reintroducing a save-draft lifecycle into Flow 01 without a real business flow
- validating selected programs through direct catalog writes
- storing only foreign references instead of onboarding-owned snapshots
- making onboarding own agreement, payment, or activation truth
- adding root-level controller files or new onboarding behavior outside `src/modules/franchise-onboarding/`