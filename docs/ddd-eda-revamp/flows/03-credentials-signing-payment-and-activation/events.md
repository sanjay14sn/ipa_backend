# Flow 03 Events: Credentials, Signing, Payment, And Activation

## Purpose

This file locks the cross-context contracts that Flow 03 actually depends on.

It intentionally stays lean. It does not turn every internal state change into a required event contract.

---

## Required Events

### `contracting.agreement-issued`

Publisher:
- `contracting`

Used by:
- `partner-identity`

Meaning:
- a draft agreement now exists for the approved franchise case

It does not mean:
- the agreement is signed
- payment is complete
- credentials were already issued
- the franchise is active

Minimum payload:
- `eventId`
- `correlationId`
- `occurredAt`
- `agreementId`
- `applicationId`
- `franchiseId`
- `franchiseeId`
- `agreementNumber`
- `status`
- `issuedAt`

---

### `partner-identity.franchisee-credentials-issued`

Publisher:
- `partner-identity`

Used by:
- `communications`

Meaning:
- franchisee access has now been granted for the limited onboarding portal

It does not mean:
- onboarding approval just happened
- the agreement is signed
- payment is complete
- the franchise is active

Minimum payload:
- `eventId`
- `correlationId`
- `occurredAt`
- `franchiseeId`
- `franchiseId`
- `email`
- `issuedAt`
- `mustChangePassword`

Recommended payload:
- delivery material required by `communications`, such as a temporary password or setup token

Idempotency note:
- repeated handling must not create multiple unrelated credential sets for the same unchanged business state

---

### `contracting.agreement-signed`

Publisher:
- `contracting`

Used by:
- `billing`
- `franchise-network`

Meaning:
- franchisee signature persistence is complete

It does not mean:
- payment is complete
- the franchise is active

Minimum payload:
- `eventId`
- `correlationId`
- `occurredAt`
- `agreementId`
- `franchiseId`
- `franchiseeId`
- `status`
- `signedAt`

---

### `billing.payment-captured`

Publisher:
- `billing`

Used by:
- `franchise-network`
- `communications`

Meaning:
- the agreement-linked payment is completed and verified

It does not mean:
- the franchise is active yet

Minimum payload:
- `eventId`
- `correlationId`
- `occurredAt`
- `paymentId`
- `agreementId`
- `franchiseId`
- `franchiseeId`
- `paymentType`
- `amount`
- `capturedAt`

Idempotency note:
- repeated delivery must not activate the same franchise twice

---

### `franchise-network.franchise-activated`

Publisher:
- `franchise-network`

Used by:
- `communications`

Meaning:
- the franchise is now active

Minimum payload:
- `eventId`
- `correlationId`
- `occurredAt`
- `franchiseId`
- `franchiseeId`
- `status`
- `activatedAt`

---

## Optional Events

### `contracting.agreement-sent-for-signature`

This may be useful if the implementation needs an explicit contract for:
- signature-ready messaging
- portal timeline visibility

It is not required for Flow 03 implementation readiness.

### `billing.payment-initiated`

This may be useful if another context later depends on a durable payment-start signal.

It is not required for Flow 03 implementation readiness.

---

## Activation Rule

For the target flow, activation happens only after both are true:
- `contracting.agreement-signed`
- `billing.payment-captured`

The simplest target contract is:
- `franchise-network` reacts to `billing.payment-captured`
- `franchise-network` verifies the linked agreement is already signed before activation

That keeps one activation trigger in the happy path while still enforcing both prerequisites.

---

## Current-State Note

The current codebase still differs from the target contract:
- credential email is currently triggered too early, from application submission
- payment verification currently exists through a more generic payment event

Flow 03 intentionally documents the target contracts instead:
- credentials after `agreement-issued`
- signing before payment on the happy path
- activation after signed agreement plus captured payment
