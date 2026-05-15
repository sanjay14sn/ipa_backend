# Flow 03 Checklist: Credentials, Signing, Payment, And Activation

## Purpose

This checklist is the readiness gate for Flow 03.

Flow 03 is complete at the planning level only when:
- the full flow package exists
- the participating canonical context specs are aligned
- credential issuance, signing, payment, and activation ownership are unambiguous
- the target happy path is locked as sign first, then pay, then activate

---

## Flow Summary

### Flow name
- `03-credentials-signing-payment-and-activation`

### Participating contexts
- `partner-identity`
- `contracting`
- `billing`
- `franchise-network`
- `communications` as side-effect support

### Entry point
- `contracting.agreement-issued`

### Main business outcome
- credentials are issued at the correct point
- agreement signature is persisted
- agreement-linked payment is captured
- the franchise becomes active

---

## Required Documents For This Flow

### Flow package files
- `README.md`
- `events.md`
- `repositories.md`
- `schema.md`
- `checklist.md`
- `contexts/partner-identity.flow.md`
- `contexts/contracting.flow.md`
- `contexts/billing.flow.md`
- `contexts/franchise-network.flow.md`
- `contexts/communications.flow.md`

### Canonical context files
- `contexts/partner-identity.context.md`
- `contexts/contracting.context.md`
- `contexts/billing.context.md`
- `contexts/franchise-network.context.md`
- `contexts/communications.context.md`

---

## Architectural Decisions That Must Be Locked

- credentials are issued only after `contracting.agreement-issued`
- the portal is limited and exists first to support signing and payment
- the target happy path is sign first, then pay
- activation requires both a signed agreement and a captured agreement-linked payment
- `communications` remains side-effect only
- read-only query ports are allowed where documented, such as billing needing agreement payment details

---

## Business Logic Checklist

### Credential issuance
- [ ] `partner-identity` does not issue credentials before `agreement-issued`
- [ ] credential issuance and login readiness are explicit

### Agreement signing
- [ ] franchisee can load the agreement for signing
- [ ] signing persists signature state in `contracting`
- [ ] `agreement-signed` means signature persistence only

### Payment
- [ ] payment is agreement-linked
- [ ] payment verification persists a captured payment state
- [ ] payment capture does not itself imply franchise activation

### Activation
- [ ] `franchise-network` activates only after payment capture and signed-agreement verification
- [ ] `franchise-network.franchise-activated` is emitted only after activation persistence succeeds

---

## Repository And Read-Contract Checklist

### `partner-identity`
- [ ] `IFranchiseeRepository` supports issuance timing and auth lookup

### `contracting`
- [ ] `IAgreementRepository` supports signable-agreement load and signature update

### `billing`
- [ ] `IFranchiseePaymentRepository` supports payment creation and capture verification
- [ ] `IAgreementsReadFacade` is explicit if billing reads agreement payment details synchronously

### `franchise-network`
- [ ] `IFranchiseRepository` supports activation
- [ ] any agreement-status read dependency is explicit and read-only if used

---

## Schema Checklist

### `partner-identity`
- [ ] credential issuance timing fields are explicit if persisted

### `contracting`
- [ ] agreement signature fields are explicit
- [ ] `status` supports at least `draft`, `pending-signature`, and `signed`
- [ ] payment linkage on the agreement is explicit if retained there

### `billing`
- [ ] `franchisee_payments` stores first-class `agreement_id`
- [ ] gateway identifiers and captured timestamps are explicit

### `franchise-network`
- [ ] franchise status supports `approved -> active`
- [ ] activation timestamp is explicit if required

---

## Event Contract Checklist

- [ ] `contracting.agreement-issued` starts Flow 03
- [ ] `partner-identity.franchisee-credentials-issued` means access granted only
- [ ] `contracting.agreement-signed` means signature persisted only
- [ ] `billing.payment-captured` means verified payment only
- [ ] `franchise-network.franchise-activated` means activation only
- [ ] no event silently implies more than one business milestone

---

## Future Source Files Implied By This Flow

### `partner-identity`
- [ ] credential issuance service
- [ ] auth surface aligned to delayed issuance timing

### `contracting`
- [ ] sign-agreement service and controller surface

### `billing`
- [ ] payment initiation and verification services
- [ ] agreement-payment read contract if used

### `franchise-network`
- [ ] activation service and payment-captured listener

### `communications`
- [ ] notification handling only where a real consumer exists

---

## Tests Required Before Flow 03 Can Be Considered Complete

### Domain/Application tests
- [ ] credentials are not issued before `agreement-issued`
- [ ] agreement signing persists correctly
- [ ] payment capture persists correctly
- [ ] activation does not happen without both prerequisites

### Integration tests
- [ ] happy path works: issued -> credentials -> signed -> captured -> activated
- [ ] payment replay does not activate twice
- [ ] communications side effects do not change business truth

### Schema/Repository tests
- [ ] explicit agreement linkage in payments works
- [ ] activation persistence updates the franchise state correctly

---

## Review Gate

Flow 03 may proceed only when:
- [ ] the full package exists
- [ ] canonical context docs are aligned
- [ ] event names match across all docs
- [ ] repository and read-port contracts match across all docs
- [ ] schema ownership matches across all docs
- [ ] the target happy path remains sign first, then pay, then activate
- [ ] new work is owned by exactly one bounded context under `src/modules/<context>`, controllers stay in `controllers/` and are split only by the auth surfaces this flow needs, cross-context behavior uses documented events or read-only ports, and no new business logic is assigned to `src/contexts`, `src/modules/commerce`, or `src/modules/operations`
