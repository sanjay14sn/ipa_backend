# Flow 03: Credentials, Signing, Payment, And Activation

## Goal

Flow 03 starts after a draft agreement already exists.

Its purpose is to move an approved franchise case through the first limited portal experience:
- credentials are issued after `contracting.agreement-issued`
- the franchisee logs in
- the franchisee signs the agreement
- the franchisee initiates and completes the agreement-linked payment
- the franchise becomes active

This flow deliberately follows the target workflow, not the current timing.

---

## Participating Contexts

Active in the main path:
- `partner-identity`
- `contracting`
- `billing`
- `receivables`
- `franchise-network`

Async side-effect context:
- `communications`

Not in the main runtime path:
- `franchise-onboarding`

`franchise-onboarding` has already completed its handoff before this flow begins.

---

## Main Business Outcome

At the end of this flow:
- the franchisee has limited portal access
- the agreement is signed
- the agreement-linked payment is completed
- the franchise status is active

This flow does not add:
- starter-kit assignment
- fulfillment or inventory work
- later operational franchise workflows

---

## Happy Path

1. `contracting.agreement-issued` already exists from Flow 02.
2. `partner-identity` issues franchisee credentials for the approved case.
3. `communications` sends the credential email and portal entry instructions.
4. The franchisee logs in to the limited portal.
5. `contracting` exposes the signable agreement and records franchisee signature completion.
6. `receivables` exposes the agreement payment summary and initial payable item.
   Franchisee-facing default views show compact EMI totals and next due information; full schedules are loaded only through an explicit plan read.
7. `billing` initiates payment for that receivables-owned item.
8. `billing` verifies and captures the payment.
9. `franchise-network` activates the franchise after confirming:
- the linked agreement is signed
- `receivables.initial-payable-collected` has occurred
10. `communications` may send the activation or welcome message.

---

## Key Rules

- Flow 03 starts only after `contracting.agreement-issued`.
- Credential issuance means access is now allowed. It does not mean approval just happened.
- The initial portal access is limited. Its first business purpose is agreement completion and payment.
- `receivables` owns which item is payable first on the agreement page.
- The target happy path is sign first, then pay.
- Activation requires both:
- a signed agreement
- a completed initial payable item recognized by `receivables`
- `communications` is side-effect only and does not determine business truth.

---

## Alternate And Failure Paths

Credential issuance failure:
- the franchisee cannot enter the portal yet
- retry or recovery is required
- agreement, payment, and activation must not move forward

Agreement signing failure:
- the agreement remains unsigned
- payment and activation must not move forward on the target path

Payment failure:
- the agreement may already be signed
- the franchise remains not active
- payment recovery or retry is required

Activation failure:
- the agreement may be signed and the payment may be complete
- the franchise still remains not active until activation succeeds

---

## Current-State Note

The current implementation still differs in two important ways:
- credentials are currently created and emailed too early, on application submission
- the current codebase also supports a pay-then-sign path for agreement-linked payment

These docs intentionally lock the target contract instead:
- draft agreement first
- credentials after `agreement-issued`
- sign then pay
- activate after both prerequisites are true

---

## What This Flow Deliberately Does Not Add

- starter-kit assignment
- order creation
- inventory allocation
- procurement
- fulfillment
- broader franchise operations enablement

Those belong to later flows.

---

## Notes On Supporting Docs

Flow 03 uses supporting docs because the cross-context contracts are now significant enough to deserve separate treatment:
- `events.md`
- `repositories.md`
- `schema.md`
- focused context delta docs
