# Flow 02 Checklist: Admin Review and Agreement Approval

## Purpose

This checklist is the readiness gate for Flow 02.

Flow 02 is complete at the planning level only when:
- the full flow package exists
- the participating canonical context specs are aligned
- approval and draft-agreement creation ownership are unambiguous
- the required events, repositories, and schema decisions are locked

---

## Flow Summary

### Flow name
- `02-admin-review-and-agreement-approval`

### Primary context
- `franchise-onboarding`

### Supporting context
- `contracting`

### Main business outcome
- admin approval persists on the application
- fixed agreement terms are handed off
- one draft agreement is created

### Required events
- `franchise-onboarding.application-approved`
- `franchise-onboarding.contract-requested`
- `contracting.agreement-issued`

### Secondary branch
- `franchise-onboarding.application-rejected` is real but secondary in this batch

---

## Required Documents For This Flow

### Flow package files
- `README.md`
- `events.md`
- `repositories.md`
- `schema.md`
- `checklist.md`
- `contexts/franchise-onboarding.flow.md`
- `contexts/contracting.flow.md`

### Canonical context files
- `contexts/franchise-onboarding.context.md`
- `contexts/contracting.context.md`

---

## Architectural Decisions That Must Be Locked

- `franchise-onboarding` owns approval state
- `contracting` owns agreement persistence
- approval and contract creation are separate steps connected by events
- Flow 02 ends when the draft agreement exists
- credentials, signing, payment, and activation are not part of Flow 02
- fixed agreement terms are modeled as explicit fields, not a free-form blob
- duplicate contract-request replay must not create multiple agreements

---

## Business Logic Checklist

### Approval
- [ ] only an eligible submitted application can be approved
- [ ] approval persists `approved_at` and `approved_by_admin_id`
- [ ] approval note handling is explicit if supported

### Agreement handoff
- [ ] the fixed commercial terms are explicit
- [ ] derived values such as `expiresAt` and `totalAmount` are not free-form inputs
- [ ] `contract-requested` carries enough data for `contracting` to create the draft agreement

### Draft agreement creation
- [ ] exactly one draft agreement is created for the approved application under the active deduplication rule
- [ ] `contracting.agreement-issued` is emitted only after agreement persistence succeeds

---

## Repository Contract Checklist

### `franchise-onboarding`
- [ ] `IFranchiseApplicationRepository.findById(id)`
- [ ] `IFranchiseApplicationRepository.update(application)`

### `contracting`
- [ ] `IAgreementRepository.findByApplicationId(applicationId)`
- [ ] `IAgreementRepository.create(agreement)`

### Repository guardrails
- [ ] no cross-context write repository dependency exists
- [ ] repositories do not emit events
- [ ] repository surface stays tied to Flow 02 behavior, not generic CRUD

---

## Schema Checklist

### Onboarding changes
- [ ] `franchise_applications` supports `approved` status
- [ ] `approved_at` exists
- [ ] `approved_by_admin_id` exists
- [ ] approval note handling is explicit if supported

### Contracting changes
- [ ] `agreements` exists as contracting-owned storage
- [ ] one draft agreement per approved application is enforced by lookup and/or constraint
- [ ] fixed commercial terms are first-class columns
- [ ] `issued_at` and agreement numbering are explicit

### Outbox
- [ ] onboarding durable outbox entries exist for approval and contract-request events
- [ ] contracting durable outbox entries exist for `agreement-issued`

---

## Event Contract Checklist

- [ ] `application-approved` is narrow and means approval only
- [ ] `contract-requested` is the onboarding-to-contracting handoff
- [ ] `agreement-issued` means the draft agreement exists
- [ ] none of the events imply signing, payment, credentials, or activation
- [ ] idempotency expectations are explicit for approval replay and contract creation replay

---

## Future Source Files Implied By This Flow

### `franchise-onboarding`
- [ ] approval service
- [ ] rejection service if the secondary branch is implemented now
- [ ] approval DTOs and response surface

### `contracting`
- [ ] draft-agreement creation service or listener
- [ ] agreement repository and persistence model
- [ ] agreement-issued event definition

---

## Tests Required Before Flow 02 Can Be Considered Complete

### Domain/Application tests
- [ ] invalid approval attempts fail and emit no events
- [ ] valid approval emits `application-approved` and `contract-requested`
- [ ] contract creation from `contract-requested` emits `agreement-issued`
- [ ] duplicate replay does not create multiple agreements

### Schema/Repository tests
- [ ] approval metadata persists correctly
- [ ] draft agreement persistence stores first-class terms columns
- [ ] agreement uniqueness or deduplication works under replay

---

## Review Gate

Flow 02 may proceed only when:
- [ ] the full package exists
- [ ] canonical context docs are aligned
- [ ] event names match across all docs
- [ ] repository contracts match across all docs
- [ ] schema ownership matches across all docs
- [ ] Flow 03 start point remains `contracting.agreement-issued`
- [ ] new work is owned by exactly one bounded context under `src/modules/<context>`, controllers stay in `controllers/` and are split only by the auth surfaces this flow needs, cross-context behavior uses documented events or read-only ports, and no new business logic is assigned to `src/contexts`, `src/modules/commerce`, or `src/modules/operations`
