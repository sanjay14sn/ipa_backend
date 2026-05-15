# Flow 03 Context Delta: billing

## Action

- `Create`

## Role Of The Context In This Flow

`billing` becomes active in Flow 03 as the owner of agreement-linked payment work.

It is responsible for:
- initiating payment for the signed agreement
- verifying and capturing payment completion
- publishing `billing.payment-captured`

---

## Business Logic Added By This Flow

Flow 03 adds:
- one payment record per initiated agreement payment
- gateway-order creation
- payment verification and capture persistence
- a read-only agreement payment query for amount and ownership validation

It does not add:
- refunds
- invoicing
- general commerce workflows

---

## Events Published And Subscribed In This Flow

### Published
- `billing.payment-captured`

### Subscribed
- none required for the happy path

Payment initiation may use a documented read-only query port instead of a durable subscribed event.

---

## Repository And Read-Port Impact

Required repository interface:
- `IFranchiseePaymentRepository`

Required methods:
- `create`
- `findByRazorpayOrderId`
- `updateCaptured`

Required read-only query port:
- `IAgreementsReadFacade.getAgreementForPayment(...)`

---

## Application-Service Impact

Required service files:
- `create-agreement-payment.service.ts`
- `verify-agreement-payment.service.ts`

Likely gateway adapter:
- `razorpay.gateway.ts`

Controller surface likely needed:
- payment initiation endpoint
- payment verification endpoint

---

## Persistence Impact

Primary persistence model:
- `franchisee-payment.model.ts`

Required persisted linkage:
- first-class `agreement_id`

Required durable outbox coverage:
- `billing.payment-captured`

---

## Required Source Tree Or File Impact

Key file additions:
- `domain/interfaces/i-franchisee-payment.repository.ts`
- `domain/interfaces/i-agreements-read-facade.ts`
- `domain/events/payment-captured.event.ts`
- `application/services/create-agreement-payment.service.ts`
- `application/services/verify-agreement-payment.service.ts`
- `infrastructure/persistence/franchisee-payment.model.ts`

---

## Out Of Scope In This Flow

- refund handling
- non-agreement payment flows
- activation ownership
- agreement signature ownership

---

## Acceptance Criteria For This Context In Flow 03

`billing` is correctly specified when:
- payment capture remains owned by billing
- agreement linkage is explicit
- the read-only agreement payment contract is documented
- billing does not activate franchises directly
