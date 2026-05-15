# Flow 02 Context Delta: contracting

## Action

- `Create`

## Role Of The Context In This Flow

`contracting` becomes active in Flow 02 as the owner of draft agreement creation.

It is responsible for:
- consuming `franchise-onboarding.contract-requested`
- checking whether an agreement already exists for the application
- creating one draft agreement when needed
- persisting the fixed commercial terms as first-class agreement fields
- publishing `contracting.agreement-issued`

---

## Business Logic Added By This Flow

Flow 02 adds:
- agreement identity and numbering
- one-draft-agreement-per-application behavior under the active deduplication rule
- contract creation from fixed commercial terms rather than a free-form blob

The persisted agreement terms remain explicit fields such as:
- `programId`
- `franchiseFee`
- `monthlyFee`
- `materialCost`
- `kitCost`
- `royalty`
- `ciShare`
- `franchiseShare`
- `gstFranchiseFee`
- `gstRoyalty`
- `gstMaterialCost`
- `installment`
- `tenure`

Derived values:
- `expiresAt`
- `totalAmount`

---

## Events Published And Subscribed In This Flow

### Subscribed
- `franchise-onboarding.contract-requested`

### Published
- `contracting.agreement-issued`

No signature event is required yet in Flow 02.

---

## Repository Impact

Required repository interface:
- `IAgreementRepository`

Required methods in Flow 02:
- `findByApplicationId`
- `create`

---

## Application-Service Impact

Required service files:
- `create-draft-agreement.service.ts`
- event-listener or handler for `contract-requested`

No full signing API surface is required yet.

---

## Persistence Impact

Required persistence files:
- `agreement.model.ts`
- `agreement.repository.ts`
- `agreement.mapper.ts`

Required durable outbox coverage:
- `contracting.agreement-issued`

---

## Required Source Tree Or File Impact

Key file additions:
- `domain/interfaces/i-agreement.repository.ts`
- `domain/events/agreement-issued.event.ts`
- `application/services/create-draft-agreement.service.ts`
- `infrastructure/persistence/agreement.model.ts`
- `infrastructure/repositories/agreement.repository.ts`
- `infrastructure/mappers/agreement.mapper.ts`

---

## Out Of Scope In This Flow

- signature-state progression
- payment coupling
- credential delivery
- portal behavior
- a broader agreement lifecycle API

---

## Acceptance Criteria For This Context In Flow 02

`contracting` is correctly specified when:
- agreement ownership is explicit
- one draft agreement per approved application is enforced
- the terms are modeled as explicit fields
- `agreement-issued` is emitted only after draft agreement persistence
