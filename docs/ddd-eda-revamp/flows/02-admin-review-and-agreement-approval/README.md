# Flow 02: Admin Review and Agreement Approval

## Goal

Let an internal admin review a submitted franchise application, approve it with agreement terms, and trigger draft agreement creation in `contracting`.

This flow is intentionally about approval and draft agreement creation. It does not issue credentials, start signing, or create payment work.

---

## Participating Contexts

### `franchise-onboarding`
- owns the application write model
- loads the submitted application
- records approval state and emits the fixed agreement terms handoff
- publishes the approval and contract-request events

### `contracting`
- owns agreement records
- creates the draft agreement from the approved onboarding snapshot
- publishes the agreement-issued event

### Not in the synchronous flow path
- `communications`
- `partner-identity`
- `billing`
- `franchise-network`

Those contexts begin only after this flow completes.

---

## Main Business Outcome

At the end of Flow 02:
- an admin has reviewed the submitted application
- the application is persisted in `approved` state
- the admin-entered fixed agreement terms are handed off for contract creation
- a draft agreement is created in `contracting`
- `contracting.agreement-issued` marks the handoff point to Flow 03
- no credentials are sent yet

---

## Happy Path

1. An admin opens a submitted application.
2. `franchise-onboarding` loads the application and confirms it is eligible for approval.
3. The admin enters or confirms the fixed agreement terms used by the current implementation:
- `programId`
- `franchiseFee`
- optional `downPaymentAmount`
- `installmentMonths`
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
4. When installment mode is selected, `receivables` must already own a matching onboarding draft template.
5. Derived agreement values such as `expiresAt` and `totalAmount` are calculated from those fixed terms, not entered as a free-form blob.
6. The application is updated to `approved` and approval metadata is persisted.
7. `franchise-onboarding.application-approved` and `franchise-onboarding.contract-requested` are emitted after commit.
8. `contracting` consumes `contract-requested` and creates one draft agreement with those same first-class terms columns.
9. `contracting.agreement-issued` is emitted after the agreement is persisted.

Flow 02 ends here.

---

## Key Rules

- approval happens in `franchise-onboarding`
- agreement ownership belongs to `contracting`
- the admin-filled agreement input is a fixed terms set, not a free-form payload
- installment-backed approval requires a valid receivable draft template owned by `receivables`
- the draft agreement is created from the approved onboarding snapshot plus those fixed terms columns
- credentials, first login, signing, and payment are deferred to Flow 03
- no context should interpret `agreement-issued` to mean the agreement is signed

Current fixed terms, aligned to the existing agreements implementation:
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

## Alternate And Failure Paths

- rejection is a real alternate branch, but it is secondary in this batch and does not drive the main Flow 02 contracts
- invalid approval attempt: approval fails and no approval or contract-request events are emitted
- onboarding persistence failure: no approval event is emitted
- contracting persistence failure: the application may remain approved, but no agreement-issued event exists yet and downstream Flow 03 must not start
- duplicate contract-request replay must not create multiple draft agreements for the same application

---

## What This Flow Deliberately Does Not Add

- credential email delivery
- franchisee account creation
- limited-portal login
- agreement signing
- payment initiation or capture
- franchise activation
- a full rejection-heavy supporting-doc package

Those belong to Flow 03 or later flows.

---

## Notes On Supporting Docs

The supporting docs in this package exist only where they add unique detail:
- `events.md` locks the required cross-context contracts
- `repositories.md` adds only the repo capabilities Flow 02 actually needs
- `schema.md` captures only the new approval and agreement persistence shape
- lean context deltas describe what changed in onboarding and what `contracting` now owns
