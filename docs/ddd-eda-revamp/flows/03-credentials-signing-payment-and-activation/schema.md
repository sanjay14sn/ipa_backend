# Flow 03 Schema: Credentials, Signing, Payment, And Activation

## Purpose

This document captures only the persistence shape that Flow 03 has earned.

It does not try to redesign the whole platform schema. It only locks the fields and table responsibilities needed for:
- delayed credential issuance
- agreement signature lifecycle
- agreement-linked payment
- franchise activation

---

## Scope

This schema covers:
- `partner-identity` credential issuance timing and first-login readiness
- `contracting` signature-related agreement fields
- `billing` payment linkage to the agreement
- `franchise-network` activation state on the existing franchise record

This schema does not cover:
- starter kits
- order management
- inventory
- procurement
- fulfillment
- broader operational franchise configuration

---

## Context Ownership

### `partner-identity`
Owns:
- franchisee credential state
- login readiness

### `contracting`
Owns:
- agreement lifecycle
- signature persistence

### `billing`
Owns:
- agreement-linked payment record
- payment gateway identifiers and verified payment status

### `franchise-network`
Owns:
- franchise lifecycle status
- activation outcome

---

## 1. `partner-identity`

### Primary table
- `franchisee`

### Flow 03 relevant fields

| Column | Type | Notes |
|---|---|---|
| `id` | integer | franchisee identity |
| `mail` | varchar | existing column mapped to email in the current implementation |
| `password` | varchar | credential secret or hash |
| `refresh_token` | varchar nullable | session refresh state |

### Target Flow 03 timing fields

If first-login readiness needs explicit persistence, add:

| Column | Type | Notes |
|---|---|---|
| `credentials_issued_at` | timestamptz nullable | must stay null before `contracting.agreement-issued` |
| `must_change_password` | boolean | useful for temporary password flows |

### Rule

Credential state must not be treated as issued before `contracting.agreement-issued`.

---

## 2. `contracting`

### Primary table
- `agreements`

### Flow 03 lifecycle

Relevant states:
- `draft`
- `pending-signature`
- `signed`

### Flow 03 relevant fields

| Column | Type | Notes |
|---|---|---|
| `id` | integer | agreement identity |
| `application_id` | varchar or integer | link back to approved onboarding case |
| `franchise_id` | varchar or integer | live franchise link used by later contexts |
| `franchisee_id` | integer | portal user who signs |
| `agreement_number` | varchar | business agreement reference |
| `status` | varchar | includes `draft`, `pending-signature`, `signed` |
| `program_id` | integer | fixed current implementation field |
| `franchise_fee` | numeric | fixed current implementation field |
| `monthly_fee` | numeric | fixed current implementation field |
| `material_cost` | numeric | fixed current implementation field |
| `kit_cost` | numeric | fixed current implementation field |
| `royalty` | numeric | fixed current implementation field |
| `ci_share` | numeric | fixed current implementation field |
| `franchise_share` | numeric | fixed current implementation field |
| `gst_franchise_fee` | numeric | fixed current implementation field |
| `gst_royalty` | numeric | fixed current implementation field |
| `gst_material_cost` | numeric | fixed current implementation field |
| `installment` | integer | fixed current implementation field |
| `tenure` | integer | fixed current implementation field |
| `expires_at` | timestamptz | derived term field |
| `total_amount` | numeric | derived term field |
| `franchisee_signature` | text nullable | stored signature content or reference |
| `franchisee_signed_at` | timestamptz nullable | franchisee signature timestamp |
| `date_of_signing` | date nullable | business signing date |
| `payment_id` | integer nullable | optional linkage to completed payment |
| `issued_at` | timestamptz | draft issuance time |

### Rule

Flow 03 extends the agreement from draft creation into signature completion, but agreement ownership stays in `contracting`.

---

## 3. `billing`

### Primary table
- `franchisee_payments`

### Flow 03 relevant fields

| Column | Type | Notes |
|---|---|---|
| `id` | integer | payment identity |
| `franchisee_id` | integer | payer |
| `franchise_id` | varchar or integer | linked franchise |
| `agreement_id` | integer | target first-class agreement linkage |
| `type` | varchar | payment type |
| `amount` | numeric | payable amount |
| `currency` | varchar | payment currency |
| `status` | varchar | pending, captured, failed or equivalent |
| `razorpay_order_id` | varchar nullable | payment gateway order id |
| `razorpay_payment_id` | varchar nullable | payment gateway payment id |
| `paid_at` | timestamptz nullable | verified completion time |

### Current-state note

The current implementation stores agreement linkage inside `acquirerData.agreementId`.

The target schema prefers an explicit `agreement_id` field because later activation logic depends on the agreement linkage as a first-class concept.

---

## 4. `franchise-network`

### Primary table
- `franchise`

### Flow 03 relevant fields

| Column | Type | Notes |
|---|---|---|
| `id` | varchar or integer | franchise identity |
| `franchisee_id` | integer | linked franchisee account |
| `status` | varchar | must support at least `approved` to `active` transition |
| `approved_at` | timestamptz nullable | already set earlier in the lifecycle |
| `activated_at` | timestamptz nullable | add if activation timestamp needs explicit persistence |

### Rule

No new franchise table is required for Flow 03.
The important change is the lifecycle transition from `approved` to `active`.

---

## Activation Dependency Rule

Flow 03 activation requires both:
- a signed agreement
- a completed agreement-linked payment

The schema should make those links explicit enough that activation logic does not have to guess whether the prerequisites are satisfied.

---

## Out Of Scope

Flow 03 does not add schema for:
- starter-kit assignment
- inventory
- orders
- procurement
- fulfillment
- later operational franchise management
