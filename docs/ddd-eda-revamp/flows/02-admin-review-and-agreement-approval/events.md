# Flow 02 Events: Admin Review and Agreement Approval

## Required Events

Flow 02 requires these cross-context business events:
- `franchise-onboarding.application-approved`
- `franchise-onboarding.contract-requested`
- `contracting.agreement-issued`

Optional for now:
- `franchise-onboarding.application-rejected`

Only the three required events need to be locked for Flow 02 to be implementation-ready.

---

## Publication Rules

- approval events are owned by `franchise-onboarding`
- agreement creation events are owned by `contracting`
- all required events are emitted only after successful persistence
- the events must stay narrow in meaning and must not imply later Flow 03 behavior

None of these events means:
- credentials were issued
- the agreement was signed
- payment was created or captured
- the franchise was activated

---

## `franchise-onboarding.application-approved`

Emitted when:
- a previously submitted application is persisted in `approved` state after admin review

Required payload:
- `eventId`
- `correlationId`
- `occurredAt`
- `applicationId`
- `applicationNumber`
- `status`
- `approvedAt`
- `approvedByAdminId`

Optional payload, only when a real consumer needs it:
- approval note summary
- franchise summary
- selected program summary

The event means:
- internal approval is now true

It does not mean:
- a contract exists yet
- credentials are ready to send

---

## `franchise-onboarding.contract-requested`

Emitted when:
- an approved application has the agreement/commercial input needed for `contracting` to create a draft agreement

Required payload:
- `eventId`
- `correlationId`
- `occurredAt`
- `applicationId`
- `applicationNumber`
- `approvedAt`
- applicant summary
- franchise summary
- selected program summary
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

Derived payload values when the publisher chooses to include them:
- `expiresAt`
- `totalAmount`

This is the main cross-context handoff from onboarding to contracting.

The event means:
- `contracting` now has enough information to create a draft agreement using the same fixed fee and tax columns used in the current agreements implementation

It does not mean:
- the draft agreement was already created
- the agreement is signable by the franchisee yet

---

## `contracting.agreement-issued`

Emitted when:
- a draft agreement is successfully persisted in `contracting`

Required payload:
- `eventId`
- `correlationId`
- `occurredAt`
- `agreementId`
- `applicationId`
- `agreementNumber`
- `status`
- `issuedAt`

Current Flow 02 status meaning:
- `status = 'draft'`

The created draft agreement should store the fixed terms as first-class columns, not as a free-form terms blob.

The event means:
- one draft agreement now exists for the approved application

It does not mean:
- the agreement is signed
- Flow 03 steps have started automatically

---

## Optional Rejection Event

`franchise-onboarding.application-rejected` is real, but it is not a required Flow 02 supporting-doc contract in this batch.

If it is emitted, keep it narrow:
- it means the admin rejected the application
- it does not create an agreement
- it does not imply any credential or payment behavior

---

## Idempotency

Publisher rules:
- a second approval of the same unchanged application must not emit duplicate approval events
- replayed `contract-requested` delivery must not create multiple agreements for one application

Subscriber rules:
- `contracting` should deduplicate by application or correlation policy before creating a new agreement
- downstream Flow 03 work must not start until `contracting.agreement-issued` exists
