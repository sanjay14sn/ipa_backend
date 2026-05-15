# Flow 01 Repositories: Franchise Application Submission

## Purpose

This document defines the repository and local read-model surface Flow 01 actually needs.

It restores strict implementation detail without reverting to generic CRUD inflation.

---

## Participating Contexts

Active in this flow:
- `franchise-onboarding`
- `communications`

Upstream source of availability facts:
- `academic-catalog`

No direct catalog write repository dependency is allowed.

---

## Repository Design Principle

Flow 01 needs three persistence surfaces:
- application write-model persistence
- onboarding-owned program availability reads and maintenance
- communications dispatch persistence

It does not need:
- generic delete methods
- generic list APIs
- identity repositories
- direct catalog repositories

---

## `franchise-onboarding`

### `IFranchiseApplicationRepository`

Expected file:

```text
src/modules/franchise-onboarding/domain/interfaces/i-franchise-application.repository.ts
```

Required contract:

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

Why this is enough:
- `findOpenDuplicate` supports duplicate-open-application checks
- `create` supports Flow 01 submission
- `update` is needed because Flow 02 approval builds on the same aggregate

### `IProgramReadModelRepository`

Expected file:

```text
src/modules/franchise-onboarding/domain/interfaces/i-program-read-model.repository.ts
```

Required contract:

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

Why this is enough:
- validate selected programs during submission
- maintain onboarding-owned availability data from catalog events

This repository belongs to onboarding. It is not a shared catalog repository.

---

## `communications`

### `INotificationDispatchRepository`

Expected file:

```text
src/modules/communications/domain/interfaces/i-notification-dispatch.repository.ts
```

Required contract:

```ts
export interface INotificationDispatchRepository {
  findByCorrelationId(
    correlationId: string,
  ): Promise<NotificationDispatchAggregate | null>;
  create(
    dispatch: NotificationDispatchAggregate,
  ): Promise<NotificationDispatchAggregate>;
  update(
    dispatch: NotificationDispatchAggregate,
  ): Promise<NotificationDispatchAggregate>;
}
```

Why this is enough:
- create acknowledgement work
- deduplicate repeated submission handling
- record sent or failed dispatch state

---

## Required Implementation Files

### `franchise-onboarding`

```text
infrastructure/repositories/franchise-application.repository.ts
infrastructure/repositories/program-read-model.repository.ts
infrastructure/persistence/franchise-application.model.ts
infrastructure/persistence/franchise-application-program.model.ts
infrastructure/persistence/program-read-model.model.ts
```

### `communications`

```text
infrastructure/repositories/notification-dispatch.repository.ts
infrastructure/persistence/notification-dispatch.model.ts
```

---

## Application Services Depending On These Contracts

### `franchise-onboarding`
- `submit-franchise-application.service.ts`
- `approve-franchise-application.service.ts`
- `reject-franchise-application.service.ts`
- `franchise-application-listener.service.ts`

### `communications`
- `communications-listener.service.ts`
- `send-application-acknowledgement.service.ts`

---

## Query Versus Mutation Distinction

### Mutation-oriented methods
- `create`
- `update`
- `upsert`
- `markUnavailable`

### Read-oriented methods
- `findById`
- `findByApplicationNumber`
- `findOpenDuplicate`
- `findAvailableByIds`
- `findByCorrelationId`

The surface is intentionally shaped by the actual flow rather than a generic CRUD template.

---

## Guardrails

- no direct catalog repository dependency in submission
- no identity repository dependency in Flow 01
- repositories do not publish events
- repositories do not leak ORM models outside infrastructure
