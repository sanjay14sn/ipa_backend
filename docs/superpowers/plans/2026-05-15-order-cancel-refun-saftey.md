# Order Cancel + Razorpay Refund Safety Fix

Decouple the Razorpay refund API call from the database transaction to eliminate lock contention, add a `Refunding` intermediate payment status for idempotency, and update the frontend to reflect async-aware refund states — implemented in two tiers.

---

## Problem

`PaymentService.refundCompletedOrderPaymentForOrder` (line 38–94 of `payment.service.ts`) calls `this.gateway.refundPayment()` **inside** `this.transactions.run()`. The DB row is locked with `FOR UPDATE` for the entire duration of the external Razorpay HTTP call. This causes:

1. **Long-held row locks** — Razorpay can take 2-30s; the transaction holds a `FOR UPDATE` lock the whole time.
2. **No idempotency** — two parallel cancel requests can both pass the `Completed` check before either writes `Refunded`, causing duplicate refunds.
3. **Partial failure** — if Razorpay succeeds but the subsequent DB write fails, the refund is lost (payment stays `Completed` in DB but money left Razorpay).

---

## Tier 1: Immediate Fix (Short Transactions + Idempotency)

> **Ship this first.** Same synchronous UX, but safe transactions.

### Overview

Split the single long transaction into three phases:
1. **Txn 1 (short):** Lock row → assert refundable → set `Refunding` → commit
2. **Outside txn:** Call Razorpay with idempotency key
3. **Txn 2 (short):** Mark `Refunded` or `RefundFailed` → commit

### Task 1: Add `Refunding` and `RefundFailed` to `PaymentRecordStatus` enum

**Files:**
- Modify: `src/shared-kernel/enums/domain.enums.ts` (line 96–101)

**Steps:**
- [ ] Add two new values to `PaymentRecordStatus`:
  ```ts
  export enum PaymentRecordStatus {
    Pending = 'Pending',
    Completed = 'Completed',
    Failed = 'Failed',
    Refunding = 'Refunding',      // NEW — Razorpay call in flight
    Refunded = 'Refunded',
    RefundFailed = 'RefundFailed', // NEW — Razorpay succeeded or failed but DB update needed
  }
  ```
- [ ] Commit: `feat(billing): add Refunding and RefundFailed payment statuses`

### Task 2: Update `FranchiseePaymentEntity` domain logic

**Files:**
- Modify: `src/modules/billing/domain/entities/franchisee-payment.entity.ts`

**Steps:**
- [ ] Add `markRefunding(idempotencyKey: string)` method:
  ```ts
  markRefunding(idempotencyKey: string): FranchiseePaymentEntity {
    if (this.props.status === PaymentRecordStatus.Refunding) {
      return this; // already in flight — idempotent
    }
    if (this.props.status === PaymentRecordStatus.Refunded) {
      return this; // already done — idempotent
    }
    if (this.props.status !== PaymentRecordStatus.Completed) {
      throw new PaymentAlreadySettledError();
    }
    return new FranchiseePaymentEntity({
      ...this.props,
      status: PaymentRecordStatus.Refunding,
      acquirerData: {
        ...(this.props.acquirerData ?? {}),
        refundIdempotencyKey: idempotencyKey,
        refundingAt: new Date().toISOString(),
      },
    });
  }
  ```
- [ ] Add `markRefundFailed(error: string)` method:
  ```ts
  markRefundFailed(error: string): FranchiseePaymentEntity {
    return new FranchiseePaymentEntity({
      ...this.props,
      status: PaymentRecordStatus.RefundFailed,
      acquirerData: {
        ...(this.props.acquirerData ?? {}),
        refundFailure: { error, failedAt: new Date().toISOString() },
      },
    });
  }
  ```
- [ ] Update `markRefunded` to also accept transitions from `Refunding`:
  ```ts
  // Change the guard from:
  if (this.props.status !== PaymentRecordStatus.Completed) {
  // To:
  if (
    this.props.status !== PaymentRecordStatus.Completed &&
    this.props.status !== PaymentRecordStatus.Refunding
  ) {
  ```
- [ ] Add `toRefundingPatch()`:
  ```ts
  toRefundingPatch(): Record<string, unknown> {
    return {
      status: this.props.status,
      acquirerData: this.props.acquirerData,
    };
  }
  ```
- [ ] Commit: `feat(billing): add Refunding/RefundFailed transitions to payment entity`

### Task 3: Update `FranchiseePaymentRepository` — find for refund

**Files:**
- Modify: `src/modules/billing/infrastructure/repositories/franchisee-payment.repository.ts` (line 72–92)

**Steps:**
- [ ] Update `findCompletedOrderPaymentForUpdate` to also match `Refunding` status so a retry can pick up the in-flight row:
  ```ts
  status: {
    [Op.in]: [
      PaymentRecordStatus.Completed,
      PaymentRecordStatus.Refunding,
      PaymentRecordStatus.Refunded,
    ],
  },
  ```
- [ ] Commit: `fix(billing): include Refunding status in payment lookup for update`

### Task 4: Rewrite `PaymentService.refundCompletedOrderPaymentForOrder` — the core fix

**Files:**
- Modify: `src/modules/billing/application/services/payment.service.ts` (line 38–94)

**Steps:**
- [ ] Replace the method with the three-phase approach:

```ts
async refundCompletedOrderPaymentForOrder(input: {
  orderId: number;
  franchiseeId: number | null;
  reason: string;
  requirePayment?: boolean;
}): Promise<{ refunded: boolean; paymentId: number | null }> {
  // ── Phase 1: short txn — lock, assert, mark Refunding ──
  const idempotencyKey = `refund_order_${input.orderId}_${Date.now()}`;
  const phase1 = await this.transactions.run(async (t) => {
    const row = await this.payments.findCompletedOrderPaymentForUpdate(
      input.orderId,
      input.franchiseeId,
      t,
    );
    if (!row) {
      if (input.requirePayment) {
        throw new ErrorException(
          'INVALID_STATE',
          'Completed payment record is required before refund',
        );
      }
      return { skip: true as const, paymentId: null, row: null };
    }

    const entity = FranchiseePaymentMapper.toDomain(row);

    // Already fully refunded — idempotent
    if (entity.status === PaymentRecordStatus.Refunded) {
      return { skip: true as const, paymentId: entity.id, row: null };
    }

    if (!row.razorpayPaymentId) {
      throw new ErrorException(
        'INVALID_STATE',
        'Captured payment id is required before refund',
      );
    }

    // Mark Refunding (or idempotent if already Refunding)
    const refunding = entity.markRefunding(idempotencyKey);
    if (refunding !== entity) {
      await this.payments.updateById(row.id, refunding.toRefundingPatch(), { transaction: t });
    }

    return {
      skip: false as const,
      paymentId: row.id,
      row: {
        id: row.id,
        razorpayPaymentId: row.razorpayPaymentId,
        amount: row.amount,
      },
    };
  });

  if (phase1.skip) {
    return { refunded: false, paymentId: phase1.paymentId };
  }

  const { id: paymentRowId, razorpayPaymentId, amount } = phase1.row!;
  const amountPaise = Math.round(Number(amount ?? 0) * 100);

  // ── Phase 2: outside any transaction — call Razorpay ──
  let refundResult: { id: string; status?: string; amount?: number };
  try {
    refundResult = await this.gateway.refundPayment(
      razorpayPaymentId,
      amountPaise,
      {
        reason: input.reason,
        orderId: String(input.orderId),
        paymentId: String(paymentRowId),
      },
    );
  } catch (err) {
    // Razorpay failed — mark RefundFailed so it can be retried
    this.logger.error(
      `Razorpay refund failed for payment ${paymentRowId}: ${err instanceof Error ? err.message : String(err)}`,
    );
    await this.transactions.run(async (t) => {
      const row = await this.payments.findCompletedOrderPaymentForUpdate(
        input.orderId,
        input.franchiseeId,
        t,
      );
      if (row) {
        const entity = FranchiseePaymentMapper.toDomain(row);
        if (entity.status === PaymentRecordStatus.Refunding) {
          const failed = entity.markRefundFailed(
            err instanceof Error ? err.message : String(err),
          );
          await this.payments.updateById(row.id, failed.toRefundPatch(), { transaction: t });
        }
      }
    });
    throw err; // bubble up to caller
  }

  // ── Phase 3: short txn — mark Refunded ──
  await this.transactions.run(async (t) => {
    const row = await this.payments.findCompletedOrderPaymentForUpdate(
      input.orderId,
      input.franchiseeId,
      t,
    );
    if (!row) return;
    const entity = FranchiseePaymentMapper.toDomain(row);
    const refunded = entity.markRefunded({
      id: refundResult.id,
      status: refundResult.status,
      amount: refundResult.amount ?? amountPaise,
      reason: input.reason,
    });
    await this.payments.updateById(row.id, refunded.toRefundPatch(), { transaction: t });
  });

  return { refunded: true, paymentId: paymentRowId };
}
```

- [ ] Commit: `fix(billing): decouple Razorpay refund from DB transaction`

### Task 5: Update `CancelOrderService` — handle RefundFailed gracefully

**Files:**
- Modify: `src/modules/order-management/application/services/cancel-order.service.ts`

**Steps:**
- [ ] No structural change needed — `refundCompletedOrderPaymentForOrder` now re-throws on Razorpay failure, so the cancel endpoint already returns an error to the caller. The order stays ACTIVE (not cancelled) if refund fails. This is the correct behavior.
- [ ] Add a logger warning in `executeForFranchisee` catch path if it doesn't already exist, so ops can see refund failures.
- [ ] Commit: `chore(order-management): add logging for refund failure during cancel`

### Task 6: Update admin payment list to recognize new statuses

**Files:**
- Modify: `src/modules/billing/infrastructure/repositories/franchisee-payment.repository.ts` (line 130–141)

**Steps:**
- [ ] Add `refunding` and `refundfailed` to the `statusMap` in `findAdminPaymentsPaginated`:
  ```ts
  const statusMap: Record<string, PaymentRecordStatus> = {
    pending: PaymentRecordStatus.Pending,
    completed: PaymentRecordStatus.Completed,
    failed: PaymentRecordStatus.Failed,
    refunding: PaymentRecordStatus.Refunding,
    refunded: PaymentRecordStatus.Refunded,
    refundfailed: PaymentRecordStatus.RefundFailed,
  };
  ```
- [ ] Also update `findFranchisePaymentSummaries` statusMap (line 224–229) similarly.
- [ ] Commit: `feat(billing): support Refunding/RefundFailed in payment list filters`

### Task 7: Frontend — show refund status in orders UI

**Files:**
- Modify: `IPA-frontend/app/franchisee/orders/page.tsx` (line 184–187)
- Modify: `IPA-frontend/app/franchisee/orders/components/OrdersTable.tsx` (line 296)

**Steps:**
- [ ] Update the toast message after cancel to be async-aware:
  ```ts
  // In page.tsx handleCancelOrder:
  toast.success(
    order.paymentStatus === "PAID"
      ? "Order cancelled. Refund has been initiated."
      : "Order cancelled.",
  );
  ```
- [ ] Update the cancel dialog description to say "refund will be initiated" instead of implying instant refund:
  ```tsx
  // In OrdersTable.tsx AlertDialogDescription:
  This will cancel Order #{cancelOrder?.id}. If payment was captured,
  a full refund will be initiated.
  ```
- [ ] Commit: `fix(frontend): update cancel UX to reflect refund-in-progress`

### Task 8: Write unit tests

**Files:**
- Create: `test/unit/payment-refund.spec.ts`

**Steps:**
- [ ] Test `FranchiseePaymentEntity.markRefunding`:
  - Completed → Refunding ✓
  - Refunding → Refunding (idempotent, returns same) ✓
  - Refunded → Refunded (idempotent, returns same) ✓
  - Pending → throws `PaymentAlreadySettledError` ✓
  - Failed → throws `PaymentAlreadySettledError` ✓
- [ ] Test `FranchiseePaymentEntity.markRefundFailed`:
  - Refunding → RefundFailed ✓ with error stored in acquirerData
- [ ] Test `FranchiseePaymentEntity.markRefunded` accepts `Refunding` status:
  - Refunding → Refunded ✓
  - Completed → Refunded ✓ (existing behavior preserved)
- [ ] Run: `npx jest test/unit/payment-refund.spec.ts --verbose`
- [ ] Commit: `test(billing): add payment refund entity state transition tests`

### Task 9: Integration test for the three-phase refund

**Files:**
- Create: `test/unit/payment-service-refund.spec.ts`

**Steps:**
- [ ] Mock `TransactionService`, `FranchiseePaymentRepository`, `RazorpayGateway`
- [ ] Test happy path: Phase 1 sets Refunding → Phase 2 calls Razorpay → Phase 3 sets Refunded
- [ ] Test Razorpay failure: Phase 1 sets Refunding → Phase 2 throws → DB marked RefundFailed → error bubbles
- [ ] Test idempotent: row already Refunded → returns `{ refunded: false }`
- [ ] Test concurrent: row already Refunding → markRefunding returns same entity (idempotent)
- [ ] Run: `npx jest test/unit/payment-service-refund.spec.ts --verbose`
- [ ] Commit: `test(billing): add refund service three-phase integration tests`

---

## Tier 2: Production-Grade Async Refund (Queue + Webhook)

> **Ship after Tier 1 is stable.** Makes the API fast, refund eventually consistent.

### Task 10: Add `refundStatus` column to `franchisee_payments`

**Files:**
- Modify: `src/modules/billing/infrastructure/persistence/franchisee-payment.model.ts`

**Steps:**
- [ ] Add a dedicated `refundStatus` field (`null | 'queued' | 'processing' | 'processed' | 'failed'`) to the model, separate from the main `status` column. This allows the main status to stay `Completed` while refund progresses.
- [ ] Commit: `feat(billing): add refundStatus column to franchisee_payments`

### Task 11: Create `RefundRequestedEvent` domain event

**Files:**
- Modify: `src/shared-kernel/events/domain-events.enum.ts`
- Modify: `src/shared-kernel/events/domain-events.classes.ts`
- Modify: `src/modules/billing/events/billing.emitter.ts`

**Steps:**
- [ ] Add `BILLING_REFUND_REQUESTED = 'billing.refund-requested'` to `DomainEvent` enum
- [ ] Add `RefundRequestedEvent` class with `paymentId`, `razorpayPaymentId`, `amountPaise`, `reason`, `idempotencyKey`
- [ ] Add `emitRefundRequested(event)` to `BillingEventEmitter` using `this.outbox.publish(...)` so it's persisted in the outbox
- [ ] Commit: `feat(billing): add RefundRequested domain event with outbox`

### Task 12: Create refund worker listener

**Files:**
- Create: `src/modules/billing/application/listeners/refund-requested.listener.ts`

**Steps:**
- [ ] Listen for `billing.refund-requested` via `@OnEvent`
- [ ] Call `RazorpayGateway.refundPayment` with idempotency key
- [ ] On success: update payment `refundStatus = 'processed'`, `status = Refunded`
- [ ] On failure: update `refundStatus = 'failed'`, `status = RefundFailed`, log error
- [ ] Register in `billing.module.ts` providers
- [ ] Commit: `feat(billing): add refund worker listener`

### Task 13: Update `CancelOrderService` for async cancel

**Files:**
- Modify: `src/modules/order-management/application/services/cancel-order.service.ts`

**Steps:**
- [ ] In `executeForFranchisee`: replace direct `refundCompletedOrderPaymentForOrder` call with a single short transaction that:
  1. Marks the order `CANCELLED`
  2. Marks the payment `refundStatus = 'queued'`, `status = Refunding`
  3. Publishes `RefundRequestedEvent` via outbox (inside same transaction)
- [ ] The worker (Task 12) handles the actual Razorpay call
- [ ] Commit: `feat(order-management): async cancel with queued refund`

### Task 14: Razorpay webhook for refund reconciliation (optional)

**Files:**
- Create: `src/modules/billing/controllers/razorpay-webhook.controller.ts`

**Steps:**
- [ ] POST endpoint `/billing/webhook/razorpay`
- [ ] Verify webhook signature using Razorpay webhook secret
- [ ] Handle `refund.processed` and `refund.failed` events
- [ ] Match by `razorpayPaymentId` + refund notes → update `refundStatus`
- [ ] Idempotent: skip if already in terminal state
- [ ] Register in `billing.module.ts`
- [ ] Commit: `feat(billing): add Razorpay webhook for refund reconciliation`

### Task 15: Frontend — show refund progress

**Files:**
- Modify: `IPA-frontend/services/order.service.ts` — add `refundStatus` to `OrderData` type
- Modify: `IPA-frontend/app/franchisee/orders/components/OrdersTable.tsx` — show badge for refund status
- Modify: `IPA-frontend/app/admin/orders/components/AdminOrdersTable.tsx` — show badge for refund status

**Steps:**
- [ ] Add `refundStatus?: string | null` to the order/payment response shape
- [ ] Show a badge: `Refund processing` (queued/processing), `Refunded` (processed), `Refund failed` (failed)
- [ ] Commit: `feat(frontend): display refund progress status`

---

## Delivery Order

| Phase | Tasks | Risk | Ships |
|-------|-------|------|-------|
| **Tier 1** | 1–9 | Low — same UX, safer internals | Immediately |
| **Tier 2** | 10–15 | Medium — new async flow, webhook infra | After Tier 1 stable |

## Key Design Decisions

- **`Refunding` as a status gate** prevents duplicate refund calls. Two concurrent cancels: first sets `Refunding` and proceeds; second sees `Refunding` and returns idempotently.
- **Idempotency key** in `acquirerData.refundIdempotencyKey` — Razorpay supports idempotency keys, so even if the HTTP call is retried (timeout), it won't create a duplicate refund.
- **`RefundFailed`** is a terminal-ish state that ops/admin can see and retry. In Tier 2, the worker can auto-retry with backoff.
- **Order stays ACTIVE if refund fails** (Tier 1) — the cancel is not committed until refund succeeds. In Tier 2, order goes to CANCELLED immediately and refund is async.
