# Flow 03 Repositories: Credentials, Signing, Payment, And Activation

## Purpose

This file documents only the repository and read-contract surface that Flow 03 actually needs.

It stays intentionally lean:
- enough to issue credentials
- enough to sign agreements
- enough to create and verify payment
- enough to activate the franchise

It does not force generic CRUD or speculative list APIs.

---

## `partner-identity`

### `IFranchiseeRepository`

Minimum methods:

```ts
export interface IFranchiseeRepository {
  findById(id: number): Promise<FranchiseeRecord | null>;
  findByEmail(email: string): Promise<FranchiseeRecord | null>;
  issueCredentials(input: {
    franchiseeId: number;
    passwordHash: string;
    credentialsIssuedAt: Date;
    mustChangePassword: boolean;
  }): Promise<FranchiseeRecord>;
}
```

Why Flow 03 needs this:
- the credential issuance step must be explicit and delayed until after `contracting.agreement-issued`

---

## `contracting`

### `IAgreementRepository`

Minimum methods:

```ts
export interface IAgreementRepository {
  findById(id: number): Promise<AgreementRecord | null>;
  findByIdForFranchisee(id: number, franchiseeId: number): Promise<AgreementRecord | null>;
  update(agreement: AgreementRecord): Promise<AgreementRecord>;
}
```

Why Flow 03 needs this:
- the franchisee must load the agreement for portal signing
- signature-related state must be persisted

---

## `billing`

### `IFranchiseePaymentRepository`

Minimum methods:

```ts
export interface IFranchiseePaymentRepository {
  create(payment: FranchiseePaymentRecord): Promise<FranchiseePaymentRecord>;
  findByRazorpayOrderId(orderId: string): Promise<FranchiseePaymentRecord | null>;
  updateCaptured(input: {
    paymentId: number;
    razorpayPaymentId: string;
    paidAt: Date;
    status: string;
  }): Promise<FranchiseePaymentRecord>;
}
```

Why Flow 03 needs this:
- payment initiation creates the agreement-linked payment record
- verification updates the captured payment state used by activation

---

## `franchise-network`

### `IFranchiseRepository`

Minimum methods:

```ts
export interface IFranchiseRepository {
  findById(id: string): Promise<FranchiseRecord | null>;
  activate(input: {
    franchiseId: string;
    activatedAt: Date;
    status: 'active';
  }): Promise<FranchiseRecord>;
}
```

Why Flow 03 needs this:
- the approved franchise already exists
- Flow 03 only needs to load it and move it to active

---

## Read Contract Needed By Billing

### `IAgreementsReadFacade`

Flow 03 benefits from an explicit read-only query port:

```ts
export interface IAgreementsReadFacade {
  getAgreementForPayment(
    agreementId: number,
    franchiseeId: number,
  ): Promise<AgreementForPaymentView | null>;
}
```

Why this is useful:
- billing needs payable amount and ownership validation
- a read-only port is cheaper and clearer than forcing a dedicated projection for this flow
- it keeps billing out of `contracting` write persistence

---

## Guardrails

- do not require full CRUD for these repositories
- do not expose cross-context write repositories
- do not let `billing` mutate agreement state
- do not let `franchise-network` read billing write storage directly unless that linkage is provided through event payload or an explicit read contract
- do not let `partner-identity` absorb onboarding approval logic
