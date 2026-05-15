# Flow 02 Schema: Admin Review and Agreement Approval

## Purpose

This schema captures the minimum persistence shape Flow 02 earns.

It extends onboarding from direct submission into approval, and it introduces contracting-owned draft agreement storage.

It intentionally stops before:
- credential tables
- signing tables
- payment tables
- live franchise tables

---

## Onboarding Changes

### `franchise_applications`

Flow 02 extends the existing submission table.

New locked needs:
- `status` must support at least `submitted` and `approved`
- `approved_at`
- `approved_by_admin_id`
- `approval_note` nullable

Key rules:
- `approved_at` and `approved_by_admin_id` must be set when `status = 'approved'`
- Flow 02 does not require a separate review table

This keeps approval state attached to the application that was approved.

Flow 02 does not need a generic `agreement_terms_snapshot` column on onboarding if the approval use case emits the fixed terms directly in `contract-requested` and `contracting` persists them on the agreement row.

---

## Contracting Tables

### `agreements`

This is new in Flow 02 and is owned by `contracting`.

Minimum fields:
- `id`
- `application_id`
- `agreement_number`
- `status` with current Flow 02 value `draft`
- `program_id`
- `franchise_fee`
- `monthly_fee`
- `material_cost`
- `kit_cost`
- `royalty`
- `ci_share`
- `franchise_share`
- `gst_franchise_fee`
- `gst_royalty`
- `gst_material_cost`
- `installment`
- `tenure`
- `expires_at`
- `total_amount`
- `drafted_by_admin_id`
- `issued_at`
- timestamps

Key rules:
- one draft agreement per approved application in Flow 02
- unique `agreement_number`
- unique `application_id` if the business rule is one active agreement per application
- the terms are stored as first-class columns, matching the current agreements implementation rather than a free-form JSON blob
- `expires_at` and `total_amount` are derived from the admin-entered terms

This table owns the agreement record. `franchise-onboarding` does not.

---

## Outbox Coverage

### `franchise-onboarding`

Required durable outbox entries:
- `franchise-onboarding.application-approved`
- `franchise-onboarding.contract-requested`

### `contracting`

Required durable outbox entries:
- `contracting.agreement-issued`

The outbox rows follow the same shared infrastructure shape already used for required business events:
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

---

## What This Schema Avoids On Purpose

- a credentials table
- session or login tables
- agreement-signing tables
- payment session or payment capture tables
- activation tables
- a large review sub-schema before a real review workload needs it
- a generic agreement terms blob when the business already uses fixed columns such as `material_cost` and `kit_cost`

Flow 02 ends when the draft agreement exists.
