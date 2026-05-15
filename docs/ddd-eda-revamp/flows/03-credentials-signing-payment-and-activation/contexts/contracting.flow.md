# Flow 03 Context Delta: contracting

## Action

- `Update`

## Role Of The Context In This Flow

`contracting` remains the owner of the agreement record and now extends it through the signature step.

It is responsible for:
- exposing the agreement for franchisee signature
- moving the agreement from `draft` to `pending-signature` when appropriate
- persisting franchisee signature completion
- publishing `contracting.agreement-signed`

Agreement ownership remains here, not in `franchise-onboarding`.

---

## Business Logic Added By This Flow

Flow 03 adds:
- franchisee-facing agreement load for signing
- signature persistence
- agreement lifecycle progression beyond draft

Optional later event:
- `agreement-sent-for-signature`

That event is not required to make Flow 03 implementation-ready.

---

## Events Published And Subscribed In This Flow

### Published
- `contracting.agreement-signed`

### Subscribed
- none new beyond the Flow 02 contract-request flow

---

## Repository Impact

`IAgreementRepository` now also needs:
- `findById`
- `findByIdForFranchisee`
- `update`

These are enough for signable-agreement reads and signature persistence.

---

## Application-Service Impact

Required service files:
- `get-signable-agreement.service.ts`
- `sign-agreement.service.ts`

Controller surface likely needed:
- `GET /agreements/:agreementId`
- `POST /agreements/:agreementId/sign`

---

## Persistence Impact

Agreement persistence must now support:
- `status = 'pending-signature'`
- `status = 'signed'`
- `franchisee_signature`
- `franchisee_signed_at`
- `date_of_signing`

Required durable outbox coverage:
- `contracting.agreement-signed`

---

## Required Source Tree Or File Impact

Key file additions or changes:
- `domain/events/agreement-signed.event.ts`
- `application/services/get-signable-agreement.service.ts`
- `application/services/sign-agreement.service.ts`
- controller routes for agreement read/sign

---

## Out Of Scope In This Flow

- payment ownership
- franchise activation
- onboarding approval

Current-state note:
- the current implementation can support pay-then-sign
- the target Flow 03 contract is sign then pay

---

## Acceptance Criteria For This Context In Flow 03

`contracting` is correctly specified when:
- signature completion remains owned by contracting
- `agreement-signed` is emitted only after signature persistence
- payment and activation ownership stay outside this context
