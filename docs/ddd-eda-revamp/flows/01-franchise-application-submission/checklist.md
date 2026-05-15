# Flow 01 Checklist: Franchise Application Submission

## Purpose

This checklist is the readiness gate for Flow 01.

Flow 01 is complete at the planning level only when:
- the full flow package exists
- participating canonical context specs are aligned
- submission ownership is unambiguous
- no account creation leaks into the flow

---

## Flow Summary

### Flow name
- `01-franchise-application-submission`

### Primary context
- `franchise-onboarding`

### Supporting context
- `communications`

### Upstream dependency
- `academic-catalog` availability facts

### Main lifecycle
- direct creation in `submitted`

### Required event
- `franchise-onboarding.application-submitted`

---

## Required Documents For This Flow

### Flow package files
- `README.md`
- `events.md`
- `repositories.md`
- `schema.md`
- `checklist.md`
- `contexts/franchise-onboarding.flow.md`
- `contexts/communications.flow.md`
- `contexts/academic-catalog.flow.md`

### Canonical context files
- `contexts/franchise-onboarding.context.md`
- `contexts/communications.context.md`
- `contexts/academic-catalog.context.md`

---

## Architectural Decisions That Must Be Locked

- `franchise-onboarding` owns application submission
- applications are created directly in `submitted`
- onboarding uses local availability data for program validation
- `communications` is asynchronous and does not affect submission truth
- no franchisee account is created in this flow
- optional communications observability events do not become required business contracts

---

## Business Logic Checklist

- [ ] required applicant and franchise data is explicit
- [ ] at least one selected program is required
- [ ] selected programs are validated locally
- [ ] duplicate-open-application policy is explicit
- [ ] submitted applications store program snapshots
- [ ] acknowledgement failure does not roll back a valid submission

---

## Repository Contract Checklist

### `franchise-onboarding`
- [ ] `IFranchiseApplicationRepository.findById`
- [ ] `IFranchiseApplicationRepository.findByApplicationNumber`
- [ ] `IFranchiseApplicationRepository.findOpenDuplicate`
- [ ] `IFranchiseApplicationRepository.create`
- [ ] `IFranchiseApplicationRepository.update`
- [ ] `IProgramReadModelRepository.findAvailableByIds`
- [ ] `IProgramReadModelRepository.upsert`
- [ ] `IProgramReadModelRepository.markUnavailable`

### `communications`
- [ ] `INotificationDispatchRepository.findByCorrelationId`
- [ ] `INotificationDispatchRepository.create`
- [ ] `INotificationDispatchRepository.update`

### Repository guardrails
- [ ] no direct catalog write repository dependency exists
- [ ] no identity repository exists in Flow 01
- [ ] repository surface stays flow-earned, not CRUD-by-convention

---

## Schema Checklist

- [ ] `franchise_applications`
- [ ] `franchise_application_programs`
- [ ] `program_read_models`
- [ ] `notification_dispatches`
- [ ] `outbox_events`
- [ ] application status is directly `submitted`
- [ ] selected program snapshot persistence is explicit
- [ ] onboarding-owned availability data is explicit

---

## Event Contract Checklist

- [ ] `application-submitted` payload is explicit
- [ ] `application-submitted` means submission only
- [ ] no event implies approval, account creation, or activation
- [ ] `communications.notification-*` remains optional
- [ ] idempotency rules are explicit for submission replay and acknowledgement replay

---

## Future Source Files Implied By This Flow

- [ ] submission service exists in the source-tree contract
- [ ] onboarding listener for catalog availability exists in the source-tree contract
- [ ] communications listener and acknowledgement service exist in the source-tree contract
- [ ] persistence and mapper files are explicit

---

## Tests Required Before Flow 01 Can Be Considered Complete

- [ ] valid submission emits exactly one `application-submitted`
- [ ] invalid program selection emits no submission event
- [ ] incomplete submission emits no submission event
- [ ] duplicate replay does not create duplicate submitted applications under the chosen rule
- [ ] acknowledgement failure does not change submission truth

---

## Review Gate

Flow 01 may proceed only when:
- [ ] the full package exists
- [ ] canonical context docs are aligned
- [ ] event names match across all docs
- [ ] repository contracts match across all docs
- [ ] schema ownership matches across all docs
- [ ] no save-draft lifecycle or account creation has leaked back into the flow
- [ ] new work is owned by exactly one bounded context under `src/modules/<context>`, controllers stay in `controllers/` and are split only by the auth surfaces this flow needs, cross-context behavior uses documented events or read-only ports, and no new business logic is assigned to `src/contexts`, `src/modules/commerce`, or `src/modules/operations`
