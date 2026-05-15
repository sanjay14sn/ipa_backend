# Flow 01 Events: Franchise Application Submission

## Purpose

This document locks the event contracts Flow 01 actually depends on.

It restores detailed event guidance while keeping the flow-correct simplifications:
- submission is the business event
- account creation is not part of Flow 01
- communications observability events are optional

---

## Required Event Inventory

Flow 01 requires one core cross-context business event:

1. `franchise-onboarding.application-submitted`

Optional later or observability events:
- `communications.notification-sent`
- `communications.notification-failed`

---

## Upstream Dependency

Flow 01 depends on prior catalog lifecycle facts:
- `academic-catalog.program-published`
- `academic-catalog.program-retired`

These are used to maintain onboarding-owned availability data.

They are not emitted by Flow 01 itself.

---

## Event Ownership

### Core business event owner
- `franchise-onboarding`

### Optional observability event owner
- `communications`

---

## Event Publication Rules

- the submission event is emitted only after the application is persisted successfully
- the submission event is durable because later review flows depend on it
- communications outcomes must not be part of the core submission transaction
- no event in Flow 01 may imply account creation, approval, or activation

---

## Event Contract: `franchise-onboarding.application-submitted`

### Meaning
A new franchise application exists and is ready for later review.

### Trigger
- a new application is persisted in `submitted` state

### Required payload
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

### Required `selectedPrograms` fields
- `programId`
- `programCode`
- `programName`

### Optional payload
- `franchiseType`
- address details
- extra review-facing applicant detail only when a real consumer needs it

### What the event does not mean
- approved
- rejected
- credentials issued
- franchise activated

---

## Optional Communications Events

### `communications.notification-sent`
Optional observability event when acknowledgement delivery succeeds.

### `communications.notification-failed`
Optional observability event when acknowledgement delivery fails.

These are not required Flow 01 business contracts.

If there is no real subscriber yet, communications may keep these outcomes as internal persistence and logs.

---

## Event Metadata Standards

Every Flow 01 event must include:
- `eventId`
- `correlationId`
- `occurredAt`

If versioning is added, start with:
- `version = 1`

---

## Idempotency Rules

### Publisher rules
- replayed submit requests must not create duplicate submitted applications under the chosen policy
- duplicate persisted submitted state must not emit duplicate submission events

### Subscriber rules
- `communications` must deduplicate repeated submission delivery safely
- communication replay must not affect the fact that the application is already submitted

---

## Rejected Event Ideas For This Flow

The following are intentionally not part of Flow 01:
- `partner-identity.franchisee-created`
- `partner-identity.credentials-issued`
- `franchise-onboarding.application-approved`
- `billing.payment-created`
- `franchise-network.franchise-activated`

Reason:
- they belong to later flows
- they would incorrectly collapse later business milestones into submission
