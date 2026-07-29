# partner-identity Bounded Context

> **2026-07-29 auth revamp:** refresh tokens no longer exist. Sessions are
> single JWTs backed by server-side Redis liveness records with a sliding idle
> window (`sess:{sid}`, owned by `src/infrastructure/auth/`). Mentions of
> "refresh" and `refresh_token` below are historical. See `docs/auth-revamp/`
> at the repo root.

## 1. Purpose

`partner-identity` owns external partner credential issuance and authentication.

For Flow 09, franchisees may remain authenticated while `receivables` limits them to the payment/compliance portal.

It is the single source of truth for:
- franchisee credential state
- Course Instructor credential state
- password and refresh-token state
- franchisee login access
- Course Instructor login access
- limited portal access timing

Target location:

```text
src/modules/partner-identity/
```

---

## 2. Responsibilities

`partner-identity` is responsible for:
- issuing franchisee credentials when the business flow allows it
- issuing Course Instructor credentials immediately after Course Instructor approval allows CI portal access
- preventing credentials from being issued too early
- login, refresh, logout, and related auth behavior
- preserving auth/session access while receivables standing blocks operational routes
- publishing `partner-identity.franchisee-credentials-issued`
- publishing `partner-identity.course-instructor-credentials-issued`

Only `partner-identity` may:
- write franchisee credential state
- write Course Instructor credential state
- define whether credentials have been issued
- own session and refresh-token state

---

## 3. Out of Scope

The following are out of scope for `partner-identity`:
- approving applications
- owning agreement records
- charging payments
- activating franchises
- deciding Course Instructor approval, training entitlement, or training progression
- deciding contract or billing workflow truth

---

## 4. Ubiquitous Language

### Franchisee Record
The credential-bearing identity record for the franchisee portal.

### Course Instructor Identity
The credential-bearing identity record that allows an approved Course Instructor to access the CI portal.

### Course Instructor Credentials Issued
The moment an approved Course Instructor receives CI portal access for agreement signing, training package payment, upcoming training dates, and progress visibility. It does not mean the Course Instructor is active for teaching.

### Credentials Issued
The moment limited portal access is granted to a franchisee or Course Instructor.

### Limited Portal Access
The first portal capability granted after agreement issuance, primarily for signing and payment completion. For Course Instructors, limited portal access allows agreement signing, training package payment, upcoming training dates, and training progress visibility.

### Must Change Password
A first-login rule that may apply when credentials are issued through a temporary password flow.

---

## 5. Aggregate Roots and Entities

### Aggregate Root

#### `FranchiseeAggregate`
This is the primary aggregate root for the context.

It owns:
- franchisee identity
- email/login identity
- password hash
- refresh-token state
- credential issuance state
- pending domain events

No child entities are required for the current documented flow set.

---

## 6. Value Objects

### `EmailAddress`
Encapsulates the franchisee login identifier.

### `PasswordHash`
Encapsulates stored credential secrets.

### `CredentialIssuanceState`
Encapsulates whether credentials are unissued or issued, and whether password rotation is required.

---

## 7. Domain Events Published

### `partner-identity.franchisee-credentials-issued`
Published when franchisee credentials are issued after `contracting.agreement-issued`.

Minimum payload:
- `eventId`
- `correlationId`
- `occurredAt`
- `franchiseeId`
- `franchiseId`
- `email`
- `issuedAt`
- `mustChangePassword`

This event means portal access was granted.

It does not mean:
- approval just happened
- the agreement is signed
- payment is complete
- the franchise is active

---

## 8. Domain Events Subscribed

### `contracting.agreement-issued`
Used to trigger credential issuance at the correct point in the business lifecycle.

No earlier event should cause credential issuance in the target flow.

---

## 9. State Model

### Primary state owner
- `FranchiseeAggregate`

### Relevant states
- `credentials-unissued`
- `credentials-issued`

### Allowed transition
- `credentials-unissued -> credentials-issued`

### Important rule

The target flow does not issue credentials at application submission time.

---

## 10. Repository Interfaces

All repository interfaces live in:

```text
src/modules/partner-identity/domain/interfaces/
```

### `IFranchiseeRepository`

```ts
export interface IFranchiseeRepository {
  findById(id: number): Promise<FranchiseeAggregate | null>;
  findByEmail(email: string): Promise<FranchiseeAggregate | null>;
  issueCredentials(input: {
    franchiseeId: number;
    passwordHash: string;
    credentialsIssuedAt: Date;
    mustChangePassword: boolean;
  }): Promise<FranchiseeAggregate>;
}
```

Repository rules:
- repository surface stays focused on issuance timing and auth lookup
- no generic CRUD inflation
- no approval logic hidden in the repository

---

## 11. Application Services

All application services live in:

```text
src/modules/partner-identity/application/services/
```

Required service set:
- `issue-franchisee-credentials.service.ts`
- `franchisee-auth.service.ts`

Responsibilities:
- issue credentials when `agreement-issued` arrives
- provide login, refresh, and logout behavior for the franchisee portal

---

## 12. DTOs

All DTOs live in:

```text
src/modules/partner-identity/application/dto/
```

Required DTOs:
- `franchisee-login.dto.ts`
- `refresh-token.dto.ts`
- `auth-response.dto.ts`

Optional internal DTO:
- `issue-franchisee-credentials.dto.ts`

---

## 13. Controller Contract

Controllers live in:

```text
src/modules/partner-identity/controllers/
```

Auth-split controller files used by the current implementation:
- `public.controller.ts`: login and refresh endpoints
- `franchisee-auth.controller.ts`: authenticated profile, logout, and franchise-switch surface

Credential issuance itself remains event-driven rather than a public controller action.

Controller rules:
- create only the auth surfaces the current flow actually needs
- keep identity HTTP routes inside the owning context
- controllers must stay thin and delegate business rules to application services
- controllers must not approve applications or own agreement, payment, or activation truth

---
## 14. Persistence Models

All persistence models live in:

```text
src/modules/partner-identity/infrastructure/persistence/
```

Required model:
- `franchisee.model.ts`

Primary table:
- `franchisee`

Relevant fields:
- `id`
- `mail` or mapped email column
- `password`
- `refresh_token`
- `credentials_issued_at` if the target implementation persists issuance timing
- `must_change_password` if the target implementation supports it

---

## 15. Mappers

All mappers live in:

```text
src/modules/partner-identity/infrastructure/mappers/
```

Required mapper:
- `franchisee.mapper.ts`

---

## 16. Validators

All validators live in:

```text
src/modules/partner-identity/domain/validators/
```

Required validator:
- `franchisee-auth.validator.ts`

Responsibilities:
- credential issuance preconditions
- login input validation assumptions at the domain boundary

---

## 17. Errors

Context errors live in:

```text
src/modules/partner-identity/partner-identity.errors.ts
```

Required errors:
- `FranchiseeNotFoundError`
- `CredentialsAlreadyIssuedError`
- `InvalidFranchiseeCredentialsError`
- `FranchiseeRefreshTokenError`

---

## 18. Required Source Tree

```text
src/modules/partner-identity/
├── application/
│   ├── dto/
│   └── services/
├── controllers/
│   ├── public.controller.ts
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
├── partner-identity.module.ts
└── partner-identity.errors.ts
```

Only add the controller files, DTOs, services, or listeners the documented flows currently need. New work must stay inside this context and must not move into `src/contexts`, `src/modules/commerce`, or `src/modules/operations`.

---

## 19. File-by-File Responsibilities

- `franchisee.aggregate.ts`: credential issuance timing and auth state
- `i-franchisee.repository.ts`: franchisee persistence contract
- `franchisee-credentials-issued.event.ts`: immutable credential issuance contract
- `franchisee-auth.validator.ts`: issuance and auth validation rules
- `issue-franchisee-credentials.service.ts`: Flow 03 credential issuance orchestration
- `franchisee-auth.service.ts`: login, refresh, and logout behavior
- `controllers/public.controller.ts`: login and refresh HTTP adapter
- `controllers/franchisee-auth.controller.ts`: authenticated franchisee auth HTTP adapter
- `partner-identity.module.ts`: Nest wiring only

---

## 20. Related Flows

- `03-credentials-signing-payment-and-activation`
- `09-recurring-agreement-installments-and-compliance`

---

## 21. Anti-Patterns Forbidden

- issuing credentials at application submission time in the target flow
- letting identity services approve applications
- letting identity services own agreement, payment, or activation truth
- mixing franchise activation rules into auth logic
- adding root-level controller files or new identity behavior outside `src/modules/partner-identity/`
