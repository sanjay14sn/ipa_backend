# franchise-network Bounded Context

## 1. Purpose

`franchise-network` owns the live franchise record after activation prerequisites are met.

For Flow 09, installment-backed onboarding activates from `receivables.initial-payable-collected`, not from raw payment capture alone.
Franchise-management reads may display receivables-owned EMI summaries for tracking, but franchise-network does not own those totals, statuses, due dates, or hold policy.

It is the single source of truth for:
- franchise lifecycle status
- the transition from approved franchise to active franchise
- the activation event consumed by later operational flows

Target location:

```text
src/modules/franchise-network/
```

---

## 2. Responsibilities

`franchise-network` is responsible for:
- loading the franchise record
- moving the franchise into `active`
- exposing franchise-management read views enriched with receivables installment summaries
- publishing `franchise-network.franchise-activated`

Only `franchise-network` may:
- define that the franchise is active
- write activation state on the franchise record

---

## 3. Out of Scope

The following are out of scope for `franchise-network`:
- approving applications
- owning agreement records
- owning payment capture
- owning EMI schedule, payment standing, overdue, or hold policy
- starter-kit assignment and inventory work in Flow 03

---

## 4. Ubiquitous Language

### Franchise Record
The live franchise entity tracked by the network context.

### Approved Franchise
A franchise that exists and is eligible to become active once prerequisites are satisfied.

### Active Franchise
A franchise whose activation persistence is complete.

### Activation
The transition that happens only after the linked agreement is signed and the linked payment is captured.

---

## 5. Aggregate Roots and Entities

### Aggregate Root

#### `FranchiseAggregate`
This is the primary aggregate root for the context.

It owns:
- franchise identity
- franchisee linkage
- lifecycle status
- activation timestamp
- pending domain events

No child entities are required for the current documented flow set.

---

## 6. Value Objects

### `FranchiseStatus`
Encapsulates:
- `approved`
- `active`
- and other existing statuses such as `pending`, `rejected`, or `suspended`

### `ActivationState`
Encapsulates activation timing data such as `activatedAt`.

---

## 7. Domain Events Published

### `franchise-network.franchise-activated`
Published when franchise activation is persisted successfully.

Minimum payload:
- `eventId`
- `correlationId`
- `occurredAt`
- `franchiseId`
- `franchiseeId`
- `status`
- `activatedAt`

This event means activation is true.

---

## 8. Domain Events Subscribed

### `billing.payment-captured`
Used as the activation trigger in the target happy path.

The activation service may also rely on a documented read-only agreement-status contract to verify that the linked agreement is already signed.

---

## 9. State Model

### Primary state owner
- `FranchiseAggregate`

### Relevant states
- `approved`
- `active`

### Flow 03 transition
- `approved -> active`

### Important rule

Activation requires both:
- a signed agreement
- a captured agreement-linked payment

Payment capture alone is not enough.

---

## 10. Repository Interfaces

All repository interfaces live in:

```text
src/modules/franchise-network/domain/interfaces/
```

### `IFranchiseRepository`

```ts
export interface IFranchiseRepository {
  findById(id: string): Promise<FranchiseAggregate | null>;
  activate(input: {
    franchiseId: string;
    activatedAt: Date;
    status: 'active';
  }): Promise<FranchiseAggregate>;
}
```

### Read-only query port

```ts
export interface IAgreementStatusReadFacade {
  getAgreementActivationStatus(input: {
    agreementId: number;
    franchiseId: string;
  }): Promise<{
    agreementId: number;
    isSigned: boolean;
  } | null>;
}
```

This read-only port is allowed because the activation rule needs explicit signature verification and the current flow has not earned a dedicated projection.

---

## 11. Application Services

All application services live in:

```text
src/modules/franchise-network/application/services/
```

Required service set:
- `activate-franchise.service.ts`
- `franchise-payment-listener.service.ts`

Responsibilities:
- react to `billing.payment-captured`
- verify the linked agreement is already signed
- persist activation
- publish `franchise-activated`

---

## 12. DTOs

All DTOs live in:

```text
src/modules/franchise-network/application/dto/
```

Required DTOs:
- `activate-franchise.dto.ts`
- `franchise-response.dto.ts`

This context may remain mostly event-driven in Flow 03, but the DTO folder and file naming should still be consistent.

---

## 13. Controller Contract

Controllers live in:

```text
src/modules/franchise-network/controllers/
```

Auth-split controller files used by the current implementation:
- `franchisee-auth.controller.ts`: franchisee-facing franchise context reads and related self-service actions

Flow 03 activation itself may remain event-driven. Do not add an activation controller unless a flow explicitly requires one.

Controller rules:
- create only the auth surfaces the current flow actually needs
- keep franchise HTTP routes inside the owning context
- controllers must stay thin and must not decide payment or agreement truth
- controllers must not query ORM models directly

---
## 14. Persistence Models

All persistence models live in:

```text
src/modules/franchise-network/infrastructure/persistence/
```

Required model:
- `franchise.model.ts`

Primary table:
- `franchise`

Relevant fields:
- `id`
- `franchisee_id`
- `status`
- `approved_at`
- `activated_at`

No new franchise table is required for Flow 03.

---

## 15. Mappers

All mappers live in:

```text
src/modules/franchise-network/infrastructure/mappers/
```

Required mapper:
- `franchise.mapper.ts`

---

## 16. Validators

All validators live in:

```text
src/modules/franchise-network/domain/validators/
```

Required validator:
- `franchise-activation.validator.ts`

Responsibilities:
- activation precondition validation
- active-status transition validation

---

## 17. Errors

Context errors live in:

```text
src/modules/franchise-network/franchise-network.errors.ts
```

Required errors:
- `FranchiseNotFoundError`
- `FranchiseAlreadyActiveError`
- `FranchiseActivationPreconditionError`

---

## 18. Required Source Tree

```text
src/modules/franchise-network/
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
│   └── mappers/
├── franchise-network.module.ts
└── franchise-network.errors.ts
```

Only add the controller files, DTOs, services, or listeners the documented flows currently need. New work must stay inside this context and must not move into `src/contexts`, `src/modules/commerce`, or `src/modules/operations`.

---

## 19. File-by-File Responsibilities

- `franchise.aggregate.ts`: activation lifecycle and domain event collection
- `i-franchise.repository.ts`: franchise load and activation contract
- `i-agreement-status-read-facade.ts`: explicit read-only agreement-status contract
- `franchise-activated.event.ts`: immutable activation contract
- `franchise-activation.validator.ts`: activation precondition rules
- `activate-franchise.service.ts`: activation orchestration
- `franchise-payment-listener.service.ts`: payment-captured listener
- `controllers/franchisee-auth.controller.ts`: franchisee-facing franchise context HTTP adapter
- `franchise-network.module.ts`: Nest wiring only

---

## 20. Related Flows

- `03-credentials-signing-payment-and-activation`
- `09-recurring-agreement-installments-and-compliance`
- later starter-kit and operational flows

---

## 21. Anti-Patterns Forbidden

- activating on payment alone without verifying agreement signature
- making franchise-network the owner of agreement or payment truth
- pulling starter-kit, inventory, or commerce work into Flow 03 activation logic
- adding root-level controller files or new franchise-network behavior outside `src/modules/franchise-network/`
