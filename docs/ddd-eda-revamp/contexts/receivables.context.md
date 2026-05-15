# receivables Bounded Context

## 1. Purpose

`receivables` owns onboarding installment templates, live agreement-linked installment plans, delinquency policy, and receivables-scoped operational standing.

Target location:

```text
src/modules/receivables/
```

---

## 2. Responsibilities

`receivables` is responsible for:
- storing installment draft templates during admin term entry
- validating approval readiness when installment mode is selected
- creating live plans from `contracting.agreement-issued`
- deciding whether the initial agreement-page payment is a down payment or installment 1
- anchoring recurring due dates from the initial captured payment month
- evaluating reminders, overdue state, hold, and hold clearance
- exposing read-only payment summary and operational standing to other contexts
- exposing stable full and compact EMI split-up summaries for agreement and franchise-management views
- publishing receivables-owned business events

---

## 3. Out of Scope

The following are out of scope for `receivables`:
- application approval ownership
- agreement persistence ownership
- payment gateway capture ownership
- direct franchise lifecycle mutation
- non-onboarding recurring streams until a later flow documents them

---

## 4. Ubiquitous Language

### Receivable Template
The pre-approval onboarding installment configuration.

### Receivable Plan
The live agreement-linked schedule created from a template.

### Receivable Item
One payable item inside a plan, either `down-payment` or `installment`.

### Initial Payable Item
The first payment shown on the agreement page.

### Operational Standing
The receivables-owned access state: `awaiting-initial-payment`, `current`, `grace`, `on-hold`, or `completed`.

---

## 5. Aggregate Roots and Entities

### Aggregate Roots

#### `ReceivableTemplateAggregate`
Owns:
- `sourceDraftType`
- `sourceDraftId`
- `franchiseId`
- `franchiseeId`
- `franchiseFeePrincipal`
- `downPaymentAmount`
- `installmentMonths`
- `cycleDay`
- `shortMonthThresholdDays`

#### `ReceivablePlanAggregate`
Owns:
- `sourceType`
- `sourceId`
- `franchiseId`
- `franchiseeId`
- `agreementId`
- `standing`
- `initialPayableItemId`
- `cycleDay`
- `shortMonthThresholdDays`
- `anchorPaidAt`
- `holdReason`
- `completedAt`
- child receivable items

### Entities

#### `ReceivableItemEntity`
Owns:
- `kind`
- `sequenceNumber`
- `label`
- `amount`
- `status`
- `dueAt`
- `paidAt`
- `paymentId`
- `isInitialPayable`
- `sortOrder`

---

## 6. Value Objects

### `ReceivableStanding`
Encapsulates:
- `awaiting-initial-payment`
- `current`
- `grace`
- `on-hold`
- `completed`

### `ReceivableItemStatus`
Encapsulates:
- `scheduled`
- `due`
- `overdue`
- `paid`

### `ReceivableCyclePolicy`
Encapsulates:
- fixed cycle day `3`
- short-month threshold `7`
- business time zone `Asia/Kolkata`

---

## 7. Domain Events Published

- `receivables.initial-payable-collected`
- `receivables.installment-paid`
- `receivables.installment-overdue`
- `receivables.agreement-hold-applied`
- `receivables.agreement-hold-cleared`
- `receivables.installment-reminder-requested`

---

## 8. Domain Events Subscribed

- `contracting.agreement-issued`
- `billing.payment-captured`

---

## 9. State Model

### Template state
- present and valid
- present but invalid for the approval terms
- cleared

### Plan standing
- `awaiting-initial-payment`
- `current`
- `grace`
- `on-hold`
- `completed`

### Item status
- `scheduled`
- `due`
- `overdue`
- `paid`

Important rules:
- down payment is optional
- down payment is deducted before installment splitting
- `installmentMonths` counts only monthly installments
- recurring due dates are finalized only after the initial payable item is captured

---

## 10. Repository Interfaces

All repository interfaces live in:

```text
src/modules/receivables/domain/interfaces/
```

Required contracts:
- `IReceivableDraftTemplateReadFacade`
- `IAgreementReceivableSummaryReadFacade`
- `IOperationalStandingReadFacade`
- `IReceivableItemReadFacade`

Required repository behavior:
- find, upsert, and clear template by source draft id
- find plan by agreement id, franchise id, or receivable item id
- create and save plan
- list open plans
- record actions once per reminder/overdue/hold key

---

## 11. Application Services

All application services live in:

```text
src/modules/receivables/application/services/
```

Required services:
- `receivable-template.service.ts`
- `receivable-plan.service.ts`
- `receivables-read.facade.ts`
- `receivables.emitter.ts`
- `receivable-scheduler.service.ts`

Required listeners:
- `agreement-issued.listener.ts`
- `billing-payment-captured.listener.ts`

---

## 12. DTOs

All DTOs live in:

```text
src/modules/receivables/application/dto/
```

Required DTOs:
- `upsert-onboarding-receivable-template.dto.ts`

---

## 13. Controller Contract

Controllers live in:

```text
src/modules/receivables/controllers/
```

Current controller files:
- `admin-auth.controller.ts`
- `franchisee-auth.controller.ts`

Admin surface:
- upsert onboarding receivable template
- read template
- read template readiness
- read full agreement receivable summary, including all installment items

Franchisee surface:
- compact agreement payment summary with totals, initial payable, next due, and payment-history count
- explicit agreement plan detail for full schedule display
- payment history
- current operational standing

Admin surface exposes full agreement receivable summary for read-only EMI inspection. Franchisee default surfaces consume compact summaries; full schedules are returned only from explicit plan reads. Agreement and franchise-management pages must not copy EMI totals or statuses into `contracting` or `franchise-network`.

---

## 14. Persistence Models

All persistence models live in:

```text
src/modules/receivables/infrastructure/persistence/
```

Owned tables:
- `receivable_templates`
- `receivable_plans`
- `receivable_items`
- `receivable_actions`

---

## 15. Mappers

All mappers live in:

```text
src/modules/receivables/infrastructure/mappers/
```

Required mappers:
- `receivable-template.mapper.ts`
- `receivable-plan.mapper.ts`

---

## 16. Validators

All validators live in:

```text
src/modules/receivables/domain/validators/
```

Required validator:
- `receivable-template.validator.ts`

---

## 17. Errors

Context errors live in:

```text
src/modules/receivables/receivables.errors.ts
```

Required errors:
- `ReceivableTemplateNotFoundError`
- `ReceivablePlanNotFoundError`
- `ReceivableItemNotFoundError`
- `InvalidReceivableTemplateError`
- `InvalidReceivablePlanStateError`
- `ReceivableAccessForbiddenError`

---

## 18. Required Source Tree

```text
src/modules/receivables/
├── application/
│   ├── dto/
│   ├── services/
│   └── listeners/
├── controllers/
│   ├── admin-auth.controller.ts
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
│   └── mappers/
├── receivables.module.ts
└── receivables.errors.ts
```

---

## 19. File-by-File Responsibilities

- `receivable-template.aggregate.ts`: draft-template invariants
- `receivable-plan.aggregate.ts`: item generation, anchored scheduling, standing transitions
- `receivable-item.entity.ts`: item-level payment state
- `receivable-cycle-policy.value-object.ts`: cycle-day and short-month rules
- `receivable-template.repository.ts`: template persistence
- `receivable-plan.repository.ts`: plan and item persistence
- `receivable-action.repository.ts`: idempotent reminder/overdue/hold actions
- `receivable-template.service.ts`: admin upsert/read/readiness logic
- `receivable-plan.service.ts`: plan creation, capture handling, summary reads, daily processing
- `receivables-read.facade.ts`: documented read-only cross-context port
- `receivables.emitter.ts`: business event publication
- `agreement-issued.listener.ts`: agreement-to-plan handoff
- `billing-payment-captured.listener.ts`: receivable-item capture application

---

## 20. Related Flows

- `02-admin-review-and-agreement-approval`
- `03-credentials-signing-payment-and-activation`
- `09-recurring-agreement-installments-and-compliance`

---

## 21. Anti-Patterns Forbidden

- putting installment policy in `billing`
- putting hold truth in `contracting`
- mutating franchise lifecycle status automatically for receivable delinquency
- writing receivables tables from another context
- using onboarding `monthlyFee`, `royalty`, `materialCost`, or `kitCost` as the v1 split principal
