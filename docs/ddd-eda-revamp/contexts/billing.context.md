# billing Bounded Context

## 1. Purpose

`billing` owns agreement-linked payment initiation and verification.

For Flow 09, `billing` also initiates receivable-item-backed agreement payments while still leaving installment schedules, reminders, and holds to `receivables`.

It is the single source of truth for:
- payment records
- payment payer identity
- payment gateway identifiers
- verified payment completion for agreement-linked payments

Target location:

```text
src/modules/billing/
```

---

## 2. Responsibilities

`billing` is responsible for:
- initiating payment for a payable agreement
- initiating payment for a payable receivable item
- initiating Course Instructor-paid CI training package payments
- persisting gateway linkage
- verifying and recording captured payment completion
- publishing `billing.payment-captured`

Only `billing` may:
- write payment records
- define payment payer identity
- decide whether payment capture is verified
- publish payment completion events

---

## 3. Out of Scope

The following are out of scope for `billing`:
- approving applications
- owning agreement signature state
- activating franchises
- general commerce, refunds, or settlement workflows unless later flows earn them
- deciding Course Instructor training entitlement or progression

---

## 4. Ubiquitous Language

### Agreement Payment
The payment tied to one agreement that must be completed before activation.

### Payment Payer
The actor who pays a payment record. Current payer types are franchisee and Course Instructor.

### Course Instructor Training Payment
A Course Instructor-paid payment for one or more consecutive CI Training Packages. It uses payment type `CI_TRAINING_FEE`, stores the Course Instructor as payer, and keeps franchise linkage for reporting and admin scope.

Payment capture does not itself grant training progress. `billing.payment-captured` is the handoff that allows `ci-training` to grant package entitlement and assign/waitlist the Course Instructor.

### Payment Initiation
The step that creates the payment record and gateway order linkage.

### Captured Payment
A payment whose gateway completion is verified and persisted.

### Agreement Payment Read View
The read-only agreement data billing needs to validate amount and ownership before initiating payment.

---

## 5. Aggregate Roots and Entities

### Aggregate Root

#### `FranchiseePaymentAggregate`
This is the primary aggregate root for the context.

It owns:
- payment identity
- franchisee and franchise linkage
- agreement linkage
- amount and currency
- gateway identifiers
- lifecycle status
- pending domain events

No child entities are required for the current flow set.

---

## 6. Value Objects

### `PaymentStatus`
Encapsulates states such as:
- `pending`
- `captured`
- `failed`

### `PaymentAmount`
Encapsulates amount and currency.

### `GatewayReference`
Encapsulates external gateway identifiers such as Razorpay order and payment ids.

---

## 7. Domain Events Published

### `billing.payment-captured`
Published when an agreement-linked payment is verified and persisted as complete.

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

This event does not mean the franchise is already active.

---

## 8. Domain Events Subscribed

No durable subscribed business event is required for the current Flow 03 happy path.

`billing` may instead use a documented read-only query port to load agreement payment details before payment initiation.

---

## 9. State Model

### Primary state owner
- `FranchiseePaymentAggregate`

### States
- `pending`
- `captured`
- `failed`

### Allowed transitions
- `pending -> captured`
- `pending -> failed`

### Important rule

Payment capture does not by itself activate the franchise.

---

## 10. Repository Interfaces

All repository interfaces live in:

```text
src/modules/billing/domain/interfaces/
```

### `IFranchiseePaymentRepository`

```ts
export interface IFranchiseePaymentRepository {
  create(
    payment: FranchiseePaymentAggregate,
  ): Promise<FranchiseePaymentAggregate>;
  findByRazorpayOrderId(
    orderId: string,
  ): Promise<FranchiseePaymentAggregate | null>;
  updateCaptured(input: {
    paymentId: number;
    razorpayPaymentId: string;
    paidAt: Date;
    status: string;
  }): Promise<FranchiseePaymentAggregate>;
}
```

### Read-only query port

```ts
export interface IAgreementsReadFacade {
  getAgreementForPayment(
    agreementId: number,
    franchiseeId: number,
  ): Promise<AgreementForPaymentView | null>;
}
```

This explicit read-only port is allowed because it keeps billing out of contracting write storage and is clearer than forcing a dedicated projection for the current flow.

---

## 11. Application Services

All application services live in:

```text
src/modules/billing/application/services/
```

Required service set:
- `create-agreement-payment.service.ts`
- `verify-agreement-payment.service.ts`

Responsibilities:
- create the payment record and gateway order linkage
- verify payment completion from the gateway callback or verification path
- publish `payment-captured` after persistence succeeds

---

## 12. DTOs

All DTOs live in:

```text
src/modules/billing/application/dto/
```

Required DTOs:
- `create-agreement-payment.dto.ts`
- `verify-agreement-payment.dto.ts`
- `franchisee-payment-response.dto.ts`

DTO rules:
- validate transport shape
- do not hide agreement linkage in opaque metadata in the target design

---

## 13. Controller Contract

Controllers live in:

```text
src/modules/billing/controllers/
```

Auth-split controller files used by the current implementation:
- `franchisee-auth.controller.ts`: franchisee payment initiation, verification, and abandonment surface

Controller rules:
- create only the auth surfaces the current flow actually needs
- keep payment HTTP routes inside the billing context
- controllers must stay thin and delegate business rules to application services
- controllers must not own agreement signature truth, activate franchises, or query ORM models directly

---
## 14. Persistence Models

All persistence models live in:

```text
src/modules/billing/infrastructure/persistence/
```

Required model:
- `franchisee-payment.model.ts`

Target table:
- `franchisee_payments`

Required fields include:
- `agreement_id`
- `franchisee_id`
- `franchise_id`
- `amount`
- `currency`
- `status`
- `razorpay_order_id`
- `razorpay_payment_id`
- `paid_at`

Current-state note:
- the current implementation stores agreement linkage in gateway metadata
- the target design prefers a first-class `agreement_id`

---

## 15. Mappers

All mappers live in:

```text
src/modules/billing/infrastructure/mappers/
```

Required mapper:
- `franchisee-payment.mapper.ts`

---

## 16. Validators

All validators live in:

```text
src/modules/billing/domain/validators/
```

Required validator:
- `franchisee-payment.validator.ts`

Responsibilities:
- validate amount and agreement linkage assumptions
- validate state transition assumptions for capture

---

## 17. Errors

Context errors live in:

```text
src/modules/billing/billing.errors.ts
```

Required errors:
- `PaymentNotFoundError`
- `InvalidAgreementForPaymentError`
- `PaymentAlreadyCapturedError`
- `PaymentVerificationFailedError`

---

## 18. Required Source Tree

```text
src/modules/billing/
├── application/
│   ├── dto/
│   └── services/
├── controllers/
│   └── franchisee-auth.controller.ts
├── domain/
│   ├── entities/
│   ├── value-objects/
│   ├── interfaces/
│   ├── events/
│   └── validators/
├── infrastructure/
│   ├── persistence/
│   ├── repositories/
│   ├── mappers/
│   └── gateways/
├── billing.module.ts
└── billing.errors.ts
```

Only add the controller files, DTOs, services, or gateway adapters the documented flows currently need. New work must stay inside this context and must not move into `src/contexts`, `src/modules/commerce`, or `src/modules/operations`.

---

## 19. File-by-File Responsibilities

- `franchisee-payment.aggregate.ts`: payment lifecycle and domain event collection
- `i-franchisee-payment.repository.ts`: payment persistence contract
- `i-agreements-read-facade.ts`: explicit read-only agreement payment contract
- `payment-captured.event.ts`: immutable payment completion contract
- `franchisee-payment.validator.ts`: aggregate-wide validation rules
- `franchisee-payment.repository.ts`: payment persistence implementation
- `create-agreement-payment.service.ts`: payment initiation orchestration
- `verify-agreement-payment.service.ts`: payment verification orchestration
- `controllers/franchisee-auth.controller.ts`: thin franchisee payment HTTP adapter
- `billing.module.ts`: Nest wiring only

---

## 20. Related Flows

- `03-credentials-signing-payment-and-activation`
- `09-recurring-agreement-installments-and-compliance`
- later refund or commerce flows if they are documented later

---

## 21. Anti-Patterns Forbidden

- letting billing own agreement signature truth
- letting billing activate franchises directly
- hiding agreement linkage only inside gateway metadata in the target design
- forcing a projection when a documented read-only port is simpler for the current flow
- adding root-level controller files or new billing behavior outside `src/modules/billing/`
