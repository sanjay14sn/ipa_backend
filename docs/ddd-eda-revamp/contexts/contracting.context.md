# contracting Bounded Context

## 1. Purpose

`contracting` owns agreement records created after onboarding approval.

For Flow 09, `contracting.agreement-issued` is the handoff that allows `receivables` to create the live installment plan, and agreement reads include receivables-owned installment summary and standing.

It is the single source of truth for:
- draft agreement persistence
- agreement identity and numbering
- fixed commercial terms stored on the agreement
- agreement signature state
- agreement lifecycle events consumed by later flows

Target location:

```text
src/modules/contracting/
```

---

## 2. Responsibilities

`contracting` is responsible for:
- consuming the onboarding contract-request handoff
- creating and storing one draft agreement per approved application under the active deduplication rule
- exposing the agreement for franchisee signature in Flow 03
- exposing receivables-backed compact EMI summary in agreement lists
- exposing full EMI split-up in admin agreement detail and compact EMI summary in franchisee agreement detail
- persisting franchisee signature state
- creating and storing CI Agreements after Course Instructor approval
- issuing CI Agreements automatically from the Course Instructor approval handoff
- enforcing CI Agreement signature order: Course Instructor signs first, then franchisee signs
- exposing CI Agreements to the franchisee as read-only while waiting for Course Instructor signature
- publishing `agreement-issued` and `agreement-signed`

Only `contracting` may:
- write agreement rows
- define agreement signature completion
- publish agreement lifecycle events

---

## 3. Out of Scope

The following are out of scope for `contracting`:
- approving applications
- approving Course Instructor applications
- creating credentials
- charging payments
- activating franchises
- deciding Course Instructor training entitlement or progression
- renewing or extending expired CI Agreements in v1
- sending notifications directly

`franchise-onboarding` owns franchise approval. `course-instructor` owns Course Instructor approval. `contracting` owns agreements after those handoffs.

---

## 4. Ubiquitous Language

### Draft Agreement
The first persisted agreement created from an approved application and the fixed commercial terms handoff.

### Agreement Number
The business reference for the agreement.

### Contract Request
The onboarding-to-contracting event that provides enough data to create the draft agreement.

### Pending Signature
The agreement state in which the franchisee can review and sign the agreement.

### Signed Agreement
The agreement whose franchisee signature persistence is complete.

### CI Agreement
The agreement issued for an approved Course Instructor. The agreement includes the admin-approved CI validity term and validates the Course Instructor relationship before any training attendance can happen.

CI Agreement status is separate from Course Instructor application approval, training package payment, and training progression.

### Pending CI Signature
The CI Agreement state in which the Course Instructor must sign before the franchisee can sign.

### Pending Franchisee Signature
The CI Agreement state in which the Course Instructor has signed and the franchisee must sign for the agreement to become valid.

Franchisees may view a CI Agreement before this state, but they cannot sign until the Course Instructor signature is complete.

### Fixed Commercial Terms
The first-class fields used by the current implementation, such as `franchiseFee`, `monthlyFee`, `materialCost`, `kitCost`, `royalty`, `installment`, and `tenure`.

---

## 5. Aggregate Roots and Entities

### Aggregate Root

#### `AgreementAggregate`
This is the primary aggregate root for the context.

It owns:
- agreement identity and number
- source application id
- franchise and franchisee linkage
- commercial terms
- signature state
- lifecycle status
- pending domain events

### Child Entities

For the current documented flow set, the agreement can remain a single aggregate without mandatory child entities.

If later flows introduce negotiation, attachments, or signing parties, they can be added as children then.

---

## 6. Value Objects

### `AgreementStatus`
Encapsulates:
- `draft`
- `pending-signature`
- `signed`

### `AgreementNumber`
Encapsulates agreement business numbering.

### `AgreementTerms`
Encapsulates the fixed commercial terms stored on the agreement.

### `SignatureData`
Encapsulates stored signature content or a signature reference plus signing timestamps.

---

## 7. Domain Events Published

### `contracting.agreement-issued`
Published when a draft agreement is persisted successfully.

Minimum payload:
- `eventId`
- `correlationId`
- `occurredAt`
- `agreementId`
- `applicationId`
- `agreementNumber`
- `status`
- `issuedAt`

### `contracting.agreement-signed`
Published when franchisee signature persistence is complete.

Minimum payload:
- `eventId`
- `correlationId`
- `occurredAt`
- `agreementId`
- `applicationId`
- `franchiseId`
- `franchiseeId`
- `status`
- `signedAt`

These events do not imply credential issuance, payment capture, or franchise activation.

---

## 8. Domain Events Subscribed

### `franchise-onboarding.contract-requested`
Used to create the first draft agreement from the approved application handoff.

No other subscribed events are required for the current documented flow set.

---

## 9. State Model

### Primary state owner
- `AgreementAggregate`

### States
- `draft`
- `pending-signature`
- `signed`

### Allowed transitions
- `draft -> pending-signature`
- `pending-signature -> signed`

### State meanings

#### `draft`
- the agreement exists
- Flow 02 ends here

#### `pending-signature`
- the agreement is ready for franchisee review and signing

#### `signed`
- franchisee signature persistence is complete

---

## 10. Repository Interfaces

All repository interfaces live in:

```text
src/modules/contracting/domain/interfaces/
```

### `IAgreementRepository`

```ts
export interface IAgreementRepository {
  findByApplicationId(applicationId: string): Promise<AgreementAggregate | null>;
  findById(id: number): Promise<AgreementAggregate | null>;
  findByIdForFranchisee(
    id: number,
    franchiseeId: number,
  ): Promise<AgreementAggregate | null>;
  create(agreement: AgreementAggregate): Promise<AgreementAggregate>;
  update(agreement: AgreementAggregate): Promise<AgreementAggregate>;
}
```

Repository rules:
- no generic `destroy` requirement
- no cross-context write repository access
- no event emission from the repository

---

## 11. Application Services

All application services live in:

```text
src/modules/contracting/application/services/
```

Required service set:
- `create-draft-agreement.service.ts`
- `get-signable-agreement.service.ts`
- `sign-agreement.service.ts`

Responsibilities:
- create draft agreements from `contract-requested`
- expose signable agreement data to the franchisee portal path
- persist signature completion and publish `agreement-signed`

---

## 12. DTOs

All DTOs live in:

```text
src/modules/contracting/application/dto/
```

Required DTOs:
- `create-draft-agreement.dto.ts`
- `sign-agreement.dto.ts`
- `agreement-response.dto.ts`

DTO rules:
- validate transport shape
- do not replace fixed commercial columns with a free-form terms blob
- do not decide approval outside contracting's own lifecycle rules

---

## 13. Controller Contract

Controllers live in:

```text
src/modules/contracting/controllers/
```

Auth-split controller files used by the current implementation:
- `admin-auth.controller.ts`: internal and admin agreement reads plus admin contract operations
- `franchisee-auth.controller.ts`: franchisee agreement reads and signing surface

Controller rules:
- create only the auth surfaces the current flow actually needs
- keep agreement HTTP routes inside the contracting context
- controllers must stay thin and delegate business rules to application services
- controllers must not approve applications, create credentials, or query ORM models directly

---
## 14. Persistence Models

All persistence models live in:

```text
src/modules/contracting/infrastructure/persistence/
```

Required model:
- `agreement.model.ts`

Target table:
- `agreements`

Required persisted terms fields:
- `program_id`
- `franchise_fee`
- `monthly_fee`
- `material_cost`
- `kit_cost`
- `royalty`
- `ci_share`
- `franchise_share`
- `gst_franchise_fee`
- `gst_royalty`
- `gst_material_cost`
- `installment`
- `tenure`

Derived persisted values:
- `expires_at`
- `total_amount`

Signature-related fields:
- `franchisee_signature`
- `franchisee_signed_at`
- `date_of_signing`
- `payment_id`

---

## 15. Mappers

All mappers live in:

```text
src/modules/contracting/infrastructure/mappers/
```

Required mapper:
- `agreement.mapper.ts`

Mapper rules:
- pure transformations only
- no DB calls
- no event logic

---

## 16. Validators

All validators live in:

```text
src/modules/contracting/domain/validators/
```

Required validator:
- `agreement.validator.ts`

Responsibilities:
- draft-agreement completeness
- fixed commercial term validation
- signature transition validation

---

## 17. Errors

Context errors live in:

```text
src/modules/contracting/contracting.errors.ts
```

Required errors:
- `AgreementNotFoundError`
- `DuplicateAgreementForApplicationError`
- `AgreementNotSignableError`
- `AgreementAlreadySignedError`
- `InvalidAgreementTermsError`

---

## 18. Required Source Tree

```text
src/modules/contracting/
├── application/
│   ├── dto/
│   └── services/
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
├── contracting.module.ts
└── contracting.errors.ts
```

Only add the controller files, DTOs, services, or signature helpers the documented flows currently need. New work must stay inside this context and must not move into `src/contexts`, `src/modules/commerce`, or `src/modules/operations`.

---

## 19. File-by-File Responsibilities

- `agreement.aggregate.ts`: draft and signature lifecycle plus domain event collection
- `agreement-terms.value-object.ts`: fixed commercial terms semantics
- `signature-data.value-object.ts`: franchisee signature semantics
- `i-agreement.repository.ts`: agreement load/save contract
- `agreement-issued.event.ts`: immutable draft-agreement event contract
- `agreement-signed.event.ts`: immutable signature completion event contract
- `agreement.validator.ts`: aggregate-wide validation rules
- `create-draft-agreement.service.ts`: Flow 02 contract-request handler
- `sign-agreement.service.ts`: Flow 03 signing orchestration
- `controllers/admin-auth.controller.ts`: internal and admin agreement HTTP adapter
- `controllers/franchisee-auth.controller.ts`: franchisee agreement read and sign HTTP adapter
- `contracting.module.ts`: Nest wiring only

---

## 20. Related Flows

- `02-admin-review-and-agreement-approval`
- `03-credentials-signing-payment-and-activation`
- `09-recurring-agreement-installments-and-compliance`

---

## 21. Anti-Patterns Forbidden

- letting onboarding write agreement tables directly
- replacing fixed commercial columns with an opaque JSON blob
- treating `agreement-issued` as equivalent to `agreement-signed`
- letting contracting own payment or activation truth
- adding root-level controller files or new contracting behavior outside `src/modules/contracting/`
