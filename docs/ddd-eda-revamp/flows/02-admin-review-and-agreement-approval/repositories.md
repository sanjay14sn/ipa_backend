# Flow 02 Repositories: Admin Review and Agreement Approval

## Purpose

Flow 02 builds on the Flow 01 submission contracts.

This flow needs only two new persistence capabilities:
- `franchise-onboarding` must load and update an existing application during approval
- `contracting` must create and de-duplicate one draft agreement per approved application

Do not add generic CRUD or later signing/payment repository APIs here.

---

## `franchise-onboarding`

### `IFranchiseApplicationRepository`

Flow 02 now requires:

```ts
export interface IFranchiseApplicationRepository {
  findById(id: string): Promise<FranchiseApplicationAggregate | null>;
  update(application: FranchiseApplicationAggregate): Promise<FranchiseApplicationAggregate>;
}
```

Why this is enough for Flow 02:
- `findById` loads the submitted application for review and approval
- `update` persists the approval decision, approval metadata, and agreement terms snapshot

Flow 01 submission methods such as `create(...)` and duplicate checks still exist, but Flow 02 does not need more than the load-and-save behavior above.

---

## `contracting`

### `IAgreementRepository`

Minimum Flow 02 contract:

```ts
export interface IAgreementRepository {
  findByApplicationId(applicationId: string): Promise<AgreementRecord | null>;
  create(agreement: AgreementRecord): Promise<AgreementRecord>;
}
```

Why this is enough for Flow 02:
- `findByApplicationId` prevents duplicate draft agreement creation for the same approved application
- `create` persists the first draft agreement with the fixed terms columns used in the current agreements implementation

That is all Flow 02 needs from contracting persistence.

The persisted agreement terms should be explicit fields such as:
- `programId`
- `franchiseFee`
- `monthlyFee`
- `materialCost`
- `kitCost`
- `royalty`
- `ciShare`
- `franchiseShare`
- `gstFranchiseFee`
- `gstRoyalty`
- `gstMaterialCost`
- `installment`
- `tenure`

with `expiresAt` and `totalAmount` derived by service logic.

---

## Intentionally Not Required Yet

- delete methods
- generic list APIs
- separate repositories for every child record
- signing-specific repository methods
- payment-related repository methods
- cross-context repository calls from onboarding into contracting or vice versa

Flow 03 can add more only if the real behavior needs it.

---

## Guardrails

- `franchise-onboarding` owns approval state, not agreement persistence
- `contracting` owns agreement persistence, not application approval
- repositories do not publish events
- repositories do not leak ORM models outside infrastructure
- duplicate contract creation is prevented by repository lookup plus persistence constraints
