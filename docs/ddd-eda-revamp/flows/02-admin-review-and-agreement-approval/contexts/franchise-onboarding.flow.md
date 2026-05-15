# Flow 02 Context Delta: franchise-onboarding

## Action

- `Update`

## Role Of The Context In This Flow

`franchise-onboarding` remains the owner of the application write model and adds approval behavior in Flow 02.

It is responsible for:
- loading a submitted application for review
- persisting approval or rejection outcome
- storing approval metadata
- accepting the fixed commercial terms used for draft agreement creation
- publishing `application-approved`
- publishing `contract-requested`

---

## Business Logic Added By This Flow

Flow 02 adds:
- approval eligibility checks
- approval metadata persistence
- rejection as a real alternate branch
- the onboarding-to-contracting handoff for draft agreement creation

The approval-time agreement input mirrors the fixed fields already used by the current implementation:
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

### Published
- `franchise-onboarding.application-approved`
- `franchise-onboarding.contract-requested`
- `franchise-onboarding.application-rejected` as the secondary branch

### Subscribed
- none new in this flow

---

## Repository Impact

`IFranchiseApplicationRepository` now needs:
- `findById`
- `update`

Flow 01 repository methods still exist, but approval behavior in Flow 02 depends on load-and-save semantics rather than new generic CRUD methods.

---

## Application-Service Impact

Required service files:
- `approve-franchise-application.service.ts`
- `reject-franchise-application.service.ts`

Optional helper files:
- approval DTOs and approval-response mapping

---

## Persistence Impact

`franchise_applications` now needs approval fields such as:
- `approved_at`
- `approved_by_admin_id`
- `approval_note` nullable

Required durable outbox coverage:
- `application-approved`
- `contract-requested`
- `application-rejected` if implemented now

---

## Required Source Tree Or File Impact

Key file additions or changes:
- `application/services/approve-franchise-application.service.ts`
- `application/services/reject-franchise-application.service.ts`
- `application/dto/approve-franchise-application.dto.ts`
- `application/dto/reject-franchise-application.dto.ts`
- `domain/events/application-approved.event.ts`
- `domain/events/contract-requested.event.ts`
- `domain/events/application-rejected.event.ts`

---

## Out Of Scope In This Flow

- credential issuance
- first login
- agreement signing
- payment initiation or capture
- franchise activation

Flow 02 ends when the draft agreement exists.

---

## Acceptance Criteria For This Context In Flow 02

`franchise-onboarding` is correctly specified when:
- approval remains owned by onboarding
- the fixed terms handoff is explicit
- agreement ownership still stays outside onboarding
- Flow 03 begins only after `contracting.agreement-issued`
