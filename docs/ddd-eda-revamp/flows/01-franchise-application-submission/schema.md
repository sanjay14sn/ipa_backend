# Flow 01 Schema: Franchise Application Submission

## Purpose

This document defines the persistence shape Flow 01 needs for direct application submission.

It restores detailed schema guidance while keeping the important simplifications:
- no save-draft application state
- onboarding-owned submission snapshots
- onboarding-owned availability data
- communications-owned dispatch persistence

---

## Scope

This schema covers:
- applicant snapshot capture
- franchise proposal snapshot capture
- selected program snapshot capture
- onboarding-owned program availability data
- submitted application persistence
- asynchronous acknowledgement persistence

It does not cover:
- approval or rejection persistence beyond what later flows add
- account tables
- agreement tables
- payment tables
- activation tables

---

## Context Ownership

### `franchise-onboarding`
Owns:
- `franchise_applications`
- `franchise_application_programs`
- `program_read_models`
- durable submission-event outbox

### `communications`
Owns:
- `notification_dispatches`

---

## Schema Design Rules

- application submission is persisted directly as `submitted`
- selected programs are copied into onboarding-owned storage
- onboarding validates programs against `program_read_models`
- the application is not a user-account row
- communications side effects do not change application state

---

## Pictorial Schema Representation

```mermaid
erDiagram
    FRANCHISE_APPLICATIONS ||--o{ FRANCHISE_APPLICATION_PROGRAMS : contains
    FRANCHISE_APPLICATIONS ||--o{ OUTBOX_EVENTS : emits
    PROGRAM_READ_MODELS ||--o{ FRANCHISE_APPLICATION_PROGRAMS : validates
    FRANCHISE_APPLICATIONS ||--o{ NOTIFICATION_DISPATCHES : triggers
```

---

## Tables

## 1. `franchise_applications`

Required columns:
- `id`
- `application_number`
- `status` with current Flow 01 value `submitted`
- `applicant_full_name`
- `applicant_email`
- `applicant_phone`
- `franchise_name`
- `franchise_type`
- `city`
- `state`
- `address` nullable
- `pincode` nullable
- `submitted_at`
- timestamps

Required constraints:
- primary key on `id`
- unique `application_number`
- if `status = 'submitted'`, `submitted_at` is set
- useful duplicate-detection indexes on applicant contact fields

Flow 01 does not require a saved-draft row shape.

## 2. `franchise_application_programs`

Required columns:
- `id`
- `application_id`
- `program_id`
- `program_code`
- `program_name`
- timestamps

Required constraints:
- foreign key `application_id -> franchise_applications.id`
- unique `(application_id, program_id)`

These rows store onboarding-owned program snapshots captured at submission time.

## 3. `program_read_models`

Required columns:
- `id`
- `program_code`
- `program_name`
- `status` with values `published` or `retired`
- `last_event_id`
- `last_occurred_at`
- timestamps

Validation rule:
- a program is available for submission when local `status = 'published'`

Do not require a second persisted availability flag in v1.

## 4. `outbox_events`

Required for:
- `franchise-onboarding.application-submitted`

Required columns:
- `id`
- `aggregate_type`
- `aggregate_id`
- `event_name`
- `payload`
- `correlation_id`
- `occurred_at`
- `published_at` nullable
- `status`
- `created_at`

## 5. `notification_dispatches`

Required columns:
- `id`
- `correlation_id`
- `source_event_name`
- `template_key`
- `channel`
- `recipient`
- `status` with values `pending`, `sent`, `failed`
- `failure_reason` nullable
- `sent_at` nullable
- `failed_at` nullable
- timestamps

This table is owned entirely by `communications`.

---

## Repository-To-Schema Mapping

`IFranchiseApplicationRepository` maps to:
- `franchise_applications`
- `franchise_application_programs`

`IProgramReadModelRepository` maps to:
- `program_read_models`

`INotificationDispatchRepository` maps to:
- `notification_dispatches`

---

## Event Payload Mapping

`application-submitted` payload maps from:
- `franchise_applications.id`
- `franchise_applications.application_number`
- `franchise_applications.status`
- `franchise_applications.submitted_at`
- applicant/franchise summary columns on `franchise_applications`
- selected program snapshot rows on `franchise_application_programs`

---

## Locked Decisions For Later Flows

- Flow 01 does not create franchisee accounts
- Flow 01 does not create agreements
- Flow 01 does not create payments
- Flow 01 keeps acknowledgement as a side effect
- Flow 02 will extend the application row with approval metadata rather than replacing the submission model

---

## What This Schema Avoids On Purpose

- save-draft persistence before a save-draft flow exists
- account or credential tables in submission flow
- generic agreement or payment columns on the application row
- mandatory communications business events with no consumer
