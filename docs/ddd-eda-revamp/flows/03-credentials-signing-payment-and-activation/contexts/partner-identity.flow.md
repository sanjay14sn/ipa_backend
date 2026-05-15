# Flow 03 Context Delta: partner-identity

## Action

- `Create`

## Role Of The Context In This Flow

`partner-identity` becomes active after `contracting.agreement-issued`.

It is responsible for:
- issuing franchisee credentials after the draft agreement exists
- owning franchisee login and refresh behavior
- supporting the limited onboarding portal session
- publishing `partner-identity.franchisee-credentials-issued`

The initial portal goal is narrow:
- log in
- complete agreement signing
- complete agreement-linked payment

---

## Business Logic Added By This Flow

Flow 03 adds:
- delayed credential issuance timing
- credential-issued event publication
- limited portal access after agreement issuance

The current implementation already has auth behavior. Flow 03 changes the timing, not the existence, of that behavior.

---

## Events Published And Subscribed In This Flow

### Subscribed
- `contracting.agreement-issued`

### Published
- `partner-identity.franchisee-credentials-issued`

---

## Repository Impact

Required repository interface:
- `IFranchiseeRepository`

Required methods in Flow 03:
- `findById`
- `findByEmail`
- `issueCredentials`

---

## Application-Service Impact

Required service files:
- `issue-franchisee-credentials.service.ts`
- `franchisee-auth.service.ts`

Required controller surface:
- existing franchisee auth endpoints aligned to delayed issuance timing

---

## Persistence Impact

Primary persistence model:
- `franchisee.model.ts`

Likely target field additions if persisted:
- `credentials_issued_at`
- `must_change_password`

Required durable outbox coverage:
- `partner-identity.franchisee-credentials-issued`

---

## Required Source Tree Or File Impact

Key file additions or changes:
- `domain/events/franchisee-credentials-issued.event.ts`
- `application/services/issue-franchisee-credentials.service.ts`
- `application/services/franchisee-auth.service.ts`
- `infrastructure/repositories/franchisee.repository.ts`

---

## Out Of Scope In This Flow

- application approval
- agreement ownership
- payment ownership
- franchise activation

---

## Acceptance Criteria For This Context In Flow 03

`partner-identity` is correctly specified when:
- credentials are not issued before `agreement-issued`
- login remains owned by identity
- no agreement, payment, or activation truth leaks into this context
