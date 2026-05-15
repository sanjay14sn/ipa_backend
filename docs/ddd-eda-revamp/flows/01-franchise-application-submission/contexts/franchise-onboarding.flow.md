# Flow 01 Context Delta: franchise-onboarding

## Action

- `Create`

## Role Of The Context In This Flow

`franchise-onboarding` is the primary active context in Flow 01.

It owns:
- public application submission
- application snapshots
- onboarding-owned program availability validation
- submitted application persistence
- the `application-submitted` business event

---

## Business Logic Added By This Flow

- validate selected programs against onboarding-owned availability data
- enforce duplicate-open-application policy
- create a new application directly in `submitted` state
- persist selected program snapshots with the application
- publish `application-submitted` after commit

---

## Aggregate Changes Required

Flow 01 establishes:
- `FranchiseApplicationAggregate`
- `FranchiseApplicationProgramEntity`

The aggregate is created directly in `submitted` state in this flow.

---

## Events Published In This Flow

- `franchise-onboarding.application-submitted`

## Events Subscribed In This Flow

- `academic-catalog.program-published`
- `academic-catalog.program-retired`

These subscriptions exist only to maintain onboarding-owned availability data.

---

## Repository Impact

Required repository interfaces:
- `IFranchiseApplicationRepository`
- `IProgramReadModelRepository`

Required methods are those documented in `repositories.md` and the canonical context spec.

---

## Application-Service Impact

Required service files:
- `submit-franchise-application.service.ts`
- `franchise-application-listener.service.ts`

Flow 02 will later add approve and reject behavior on the same context.

---

## Persistence Impact

Required persistence files:
- `franchise-application.model.ts`
- `franchise-application-program.model.ts`
- `program-read-model.model.ts`

Required durable outbox coverage:
- `franchise-onboarding.application-submitted`

---

## Required Source Tree Or File Impact

```text
src/modules/franchise-onboarding/
├── application/
├── controllers/
│   └── public.controller.ts
├── domain/
├── infrastructure/
├── franchise-onboarding.module.ts
└── franchise-onboarding.errors.ts
```

Flow 01 only needs the public submission controller surface. If later flows add admin or franchisee-auth endpoints, they must stay in the same `controllers/` folder inside `franchise-onboarding`.

---

## Out Of Scope In This Flow

- save-draft state
- approval or rejection
- credential creation
- agreements
- payments
- activation

---

## Acceptance Criteria For This Context In Flow 01

`franchise-onboarding` is correctly specified when:
- it clearly owns application submission
- applications are created directly in `submitted`
- local availability validation is explicit
- no account creation is implied
