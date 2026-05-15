# Flow 01 Context Delta: academic-catalog

## Action

- `Update`

## Role Of The Context In This Flow

`academic-catalog` remains upstream-only in Flow 01.

Its responsibility in this flow is contractual:
- continue publishing `program-published`
- continue publishing `program-retired`
- keep those payloads stable enough for onboarding-owned availability data

---

## Business Logic Added Or Changed By This Flow

No new synchronous submission logic is added to `academic-catalog`.

The important change is downstream dependency:
- Flow 01 now relies on catalog lifecycle facts to validate submission choices

---

## Events Published In This Flow

- `academic-catalog.program-published`
- `academic-catalog.program-retired`

## Events Subscribed In This Flow

- none

---

## Repository Or Read-Port Impact

No new public repository methods are required in `academic-catalog` for Flow 01.

`franchise-onboarding` must not validate submission by calling catalog write storage directly.

---

## Application-Service Impact

No new application service is required in `academic-catalog` specifically for Flow 01.

The existing publish and retire services remain the contract source for downstream availability changes.

---

## Persistence Impact

No new catalog-owned tables are introduced by Flow 01.

The impact is on contract stability:
- catalog lifecycle events must remain sufficient for onboarding-owned availability data

---

## Required Source Tree Or File Impact

Files whose contract matters to Flow 01:
- `domain/events/program-published.event.ts`
- `domain/events/program-retired.event.ts`
- `application/services/publish-program.service.ts`
- `application/services/retire-program.service.ts`

---

## Out Of Scope In This Flow

- submission endpoints in catalog
- submission validation in catalog
- shared repository access for onboarding
- user account behavior

---

## Acceptance Criteria For This Context In Flow 01

`academic-catalog` is correctly specified when:
- it remains upstream-only
- its lifecycle events stay stable enough for onboarding validation
- no synchronous submission dependency on catalog writes is introduced
