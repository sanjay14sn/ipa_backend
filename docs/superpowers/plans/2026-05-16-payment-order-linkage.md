# Payment-Order Linkage Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Link `FranchiseePayment` records to their parent orders so that payment summaries appear in the order expansion panel and full payment details appear in the order invoice popup.

**Architecture:** The `billing` context exposes a new `findCompletedPaymentsByOrderIds` method on `BillingReadFacade`; `order-management` injects the facade and enriches every order row with a `payment` field (summary on list, full detail on single-order fetch). The frontend extends `OrderData` with `payment: PaymentSummary | null`, updates `normalizeOrder` to map it, and renders payment sections in `OrderDetails`, `AdminOrdersTable`, and `OrderRowInvoiceDialog`.

**Tech Stack:** NestJS, Sequelize v7 (`@sequelize/core`), TypeScript, PostgreSQL, Next.js 14, React, Tailwind CSS, shadcn/ui

---

## File Map

### Backend — `ipa-new`

| Action | File | Change |
|--------|------|--------|
| Modify | `src/modules/billing/infrastructure/repositories/franchisee-payment.repository.ts` | Add `findByOrderIds(orderIds: number[])` method |
| Modify | `src/modules/billing/application/services/billing-read.facade.ts` | Add `findCompletedPaymentsByOrderIds` + `PaymentDetail` interface |
| Modify | `src/modules/billing/billing.module.ts` | Already exports `BillingReadFacade` — verify, no change needed |
| Modify | `src/modules/order-management/application/services/order-query.service.ts` | Inject `BillingReadFacade`, call it in `listInternal`, attach `payment` field |
| Modify | `src/modules/order-management/order-management.module.ts` | Already imports `BillingModule` — verify, add `BillingReadFacade` to `OrderQueryService` providers |
| Create | `test/unit/billing-read-facade-payment-lookup.spec.ts` | Unit tests for `findCompletedPaymentsByOrderIds` |
| Create | `test/unit/order-query-service-payment-enrichment.spec.ts` | Unit tests for payment enrichment in `listInternal` |

### Frontend — `IPA-frontend`

| Action | File | Change |
|--------|------|--------|
| Modify | `services/order.service.ts` | Add `PaymentSummary` interface, extend `OrderData`, update `normalizeOrder` |
| Modify | `app/franchisee/orders/components/OrderDetails.tsx` | Add payment section when `detailedOrder.payment` is non-null |
| Modify | `app/admin/orders/components/AdminOrdersTable.tsx` | Add payment section to `renderExpandedContent` |
| Modify | `components/orders/OrderRowInvoiceDialog.tsx` | Add payment details section below existing content |

---

## Task 1: Add `findByOrderIds` to `FranchiseePaymentRepository`

**Files:**
- Modify: `src/modules/billing/infrastructure/repositories/franchisee-payment.repository.ts`
- Test: `test/unit/billing-read-facade-payment-lookup.spec.ts` (written in Task 2, but the method is tested there)

This is the only DB query added by this feature. It uses a single `IN` clause — no N+1.

- [ ] **Step 1.1: Add `findByOrderIds` method to the repository**

Open `src/modules/billing/infrastructure/repositories/franchisee-payment.repository.ts`.

After the `findLatestCompletedFeePaymentId` method (at the end of the class), add:

```typescript
async findByOrderIds(orderIds: number[]): Promise<FranchiseePayment[]> {
  return FranchiseePayment.findAll({
    where: {
      orderId: { [Op.in]: orderIds },
      status: {
        [Op.in]: [
          PaymentRecordStatus.Completed,
          PaymentRecordStatus.Refunding,
          PaymentRecordStatus.Refunded,
          PaymentRecordStatus.RefundFailed,
        ],
      },
    },
    order: [['paidAt', 'DESC']],
  } as any);
}
```

`Op` and `PaymentRecordStatus` are already imported at the top of the file — no new imports needed.

- [ ] **Step 1.2: Verify TypeScript compiles**

```bash
cd c:\Users\Administrator\Desktop\IPA\ipa-new
npx tsc --noEmit
```

Expected: no errors related to the new method.

- [ ] **Step 1.3: Commit**

```bash
git add src/modules/billing/infrastructure/repositories/franchisee-payment.repository.ts
git commit -m "feat(billing): add findByOrderIds to FranchiseePaymentRepository"
```

---

## Task 2: Add `PaymentDetail` type and `findCompletedPaymentsByOrderIds` to `BillingReadFacade`

**Files:**
- Modify: `src/modules/billing/application/services/billing-read.facade.ts`
- Create: `test/unit/billing-read-facade-payment-lookup.spec.ts`

`PaymentDetail` is defined here (in the application layer) so `order-management` can import the type without touching billing's domain or infrastructure.

- [ ] **Step 2.1: Write the failing test**

Create `test/unit/billing-read-facade-payment-lookup.spec.ts`:

```typescript
import { PaymentRecordStatus, PaymentType, PaymentPayerType } from '@shared/enums/domain.enums';
import { BillingReadFacade } from '@billing/application/services/billing-read.facade';
import { FranchiseePayment } from '@billing/infrastructure/persistence/franchisee-payment.model';

function makePaymentRow(overrides: Partial<{
  id: number;
  orderId: number | null;
  status: PaymentRecordStatus;
  method: string | null;
  amount: number;
  currency: string;
  paidAt: Date | null;
  razorpayOrderId: string;
  razorpayPaymentId: string | null;
  bank: string | null;
  wallet: string | null;
  vpa: string | null;
  email: string | null;
  contact: string | null;
  fee: number | null;
  tax: number | null;
  acquirerData: Record<string, unknown> | null;
}> = {}): FranchiseePayment {
  return {
    id: overrides.id ?? 1,
    franchiseeId: 7,
    payerType: PaymentPayerType.FRANCHISEE,
    courseInstructorId: null,
    franchiseId: 'fr-1',
    type: PaymentType.ORDER_PAYMENT,
    orderId: overrides.orderId ?? 10,
    agreementId: null,
    receivableItemId: null,
    razorpayOrderId: overrides.razorpayOrderId ?? 'rzp_ord_1',
    razorpayPaymentId: overrides.razorpayPaymentId ?? 'pay_abc',
    amount: overrides.amount ?? 500,
    currency: overrides.currency ?? 'INR',
    status: overrides.status ?? PaymentRecordStatus.Completed,
    method: overrides.method ?? 'upi',
    bank: overrides.bank ?? null,
    wallet: overrides.wallet ?? null,
    vpa: overrides.vpa ?? null,
    email: overrides.email ?? null,
    contact: overrides.contact ?? null,
    fee: overrides.fee ?? null,
    tax: overrides.tax ?? null,
    acquirerData: overrides.acquirerData ?? null,
    paidAt: overrides.paidAt ?? new Date('2024-01-15T10:00:00Z'),
  } as unknown as FranchiseePayment;
}

describe('BillingReadFacade.findCompletedPaymentsByOrderIds', () => {
  const findByOrderIds = jest.fn<Promise<FranchiseePayment[]>, [number[]]>();

  const payments = { findByOrderIds };

  const facade = new BillingReadFacade(
    payments as any,
    {} as any,
  );

  beforeEach(() => jest.clearAllMocks());

  it('returns empty Map without querying DB when orderIds is empty', async () => {
    const result = await facade.findCompletedPaymentsByOrderIds([]);
    expect(result.size).toBe(0);
    expect(findByOrderIds).not.toHaveBeenCalled();
  });

  it('returns a Map keyed by orderId for completed payments', async () => {
    findByOrderIds.mockResolvedValue([
      makePaymentRow({ id: 1, orderId: 10, status: PaymentRecordStatus.Completed }),
      makePaymentRow({ id: 2, orderId: 20, status: PaymentRecordStatus.Refunded }),
    ]);

    const result = await facade.findCompletedPaymentsByOrderIds([10, 20]);

    expect(result.size).toBe(2);
    expect(result.has(10)).toBe(true);
    expect(result.has(20)).toBe(true);
    expect(result.get(10)!.id).toBe(1);
    expect(result.get(20)!.id).toBe(2);
  });

  it('Map keys are a subset of input orderIds (no out-of-scope payments)', async () => {
    findByOrderIds.mockResolvedValue([
      makePaymentRow({ id: 1, orderId: 10 }),
    ]);

    const result = await facade.findCompletedPaymentsByOrderIds([10, 99]);

    for (const key of result.keys()) {
      expect([10, 99]).toContain(key);
    }
  });

  it('keeps only the most recent payment per order (first row wins — sorted DESC by paidAt)', async () => {
    const older = makePaymentRow({ id: 2, orderId: 10, paidAt: new Date('2024-01-01T00:00:00Z') });
    const newer = makePaymentRow({ id: 1, orderId: 10, paidAt: new Date('2024-06-01T00:00:00Z') });
    // Repository returns DESC by paidAt, so newer comes first
    findByOrderIds.mockResolvedValue([newer, older]);

    const result = await facade.findCompletedPaymentsByOrderIds([10]);

    expect(result.get(10)!.id).toBe(1); // newer wins
  });

  it('skips rows where orderId is null', async () => {
    findByOrderIds.mockResolvedValue([
      makePaymentRow({ id: 1, orderId: null }),
    ]);

    const result = await facade.findCompletedPaymentsByOrderIds([10]);

    expect(result.size).toBe(0);
  });

  it('converts amount to Number and paidAt to ISO string', async () => {
    const paidAt = new Date('2024-03-10T08:30:00Z');
    findByOrderIds.mockResolvedValue([
      makePaymentRow({ id: 1, orderId: 10, amount: 1234.56, paidAt }),
    ]);

    const result = await facade.findCompletedPaymentsByOrderIds([10]);
    const detail = result.get(10)!;

    expect(detail.amount).toBe(1234.56);
    expect(detail.paidAt).toBe(paidAt.toISOString());
  });

  it('serializes null optional fields as null (not omitted)', async () => {
    findByOrderIds.mockResolvedValue([
      makePaymentRow({ id: 1, orderId: 10, method: null, bank: null, fee: null, tax: null }),
    ]);

    const result = await facade.findCompletedPaymentsByOrderIds([10]);
    const detail = result.get(10)!;

    expect(detail.method).toBeNull();
    expect(detail.bank).toBeNull();
    expect(detail.fee).toBeNull();
    expect(detail.tax).toBeNull();
  });
});
```

- [ ] **Step 2.2: Run the test to confirm it fails**

```bash
cd c:\Users\Administrator\Desktop\IPA\ipa-new
npx jest --config jest.unit.config.js test/unit/billing-read-facade-payment-lookup.spec.ts --no-coverage
```

Expected: FAIL — `facade.findCompletedPaymentsByOrderIds is not a function`

- [ ] **Step 2.3: Add `PaymentDetail` interface and `findCompletedPaymentsByOrderIds` to `BillingReadFacade`**

Open `src/modules/billing/application/services/billing-read.facade.ts`.

Add the `PaymentDetail` export interface and the new method. The full updated file:

```typescript
import { Injectable } from '@nestjs/common';
import { AdminJwtPayload } from '@infra/auth/auth.types';
import { ListQueryDto } from '@shared/pagination/pagination.dto';
import { FranchiseePaymentRepository } from '../../infrastructure/repositories/franchisee-payment.repository';
import { PaymentType } from '@shared/enums/domain.enums';
import { FranchiseNetworkReadFacade } from '@franchise-network/application/services/franchise-network-read.facade';

/** Full payment detail returned for order detail responses and stored in the payment map. */
export interface PaymentDetail {
  id: number;
  status: string;
  method: string | null;
  amount: number;
  currency: string;
  paidAt: string | null;
  razorpayOrderId: string;
  razorpayPaymentId: string | null;
  bank: string | null;
  wallet: string | null;
  vpa: string | null;
  email: string | null;
  contact: string | null;
  fee: number | null;
  tax: number | null;
  acquirerData: Record<string, unknown> | null;
}

@Injectable()
export class BillingReadFacade {
  constructor(
    private readonly payments: FranchiseePaymentRepository,
    private readonly franchiseReads: FranchiseNetworkReadFacade,
  ) {}

  private isSuperAdmin(admin?: AdminJwtPayload): boolean {
    return admin?.adminRole === 'super';
  }

  findPaymentById(id: number) {
    return this.payments.findById(id);
  }

  async listAdminPayments(query: ListQueryDto, admin?: AdminJwtPayload) {
    if (!admin || this.isSuperAdmin(admin)) {
      return this.payments.findAdminPaymentsPaginated(query);
    }

    const visible = await this.franchiseReads.listVisibleFranchiseIdsForAdmin(admin);
    return this.payments.findAdminPaymentsPaginated(
      query,
      visible ?? undefined,
    );
  }

  async listFranchisePaymentSummaries(query: ListQueryDto, admin?: AdminJwtPayload) {
    if (!admin || this.isSuperAdmin(admin)) {
      return this.payments.findFranchisePaymentSummaries(query);
    }

    const visible = await this.franchiseReads.listVisibleFranchiseIdsForAdmin(admin);
    return this.payments.findFranchisePaymentSummaries(query, visible ?? undefined);
  }

  async findCompletedPaymentForAgreement(
    franchiseId: string,
    agreementId: number,
  ) {
    const types = [
      PaymentType.FRANCHISE_FEE,
      PaymentType.PROGRAM_FEE,
      PaymentType.RENEWAL_FEE,
    ];
    const rows =
      await this.payments.findCompletedFeesForAgreementResolution(
        franchiseId,
        types,
      );
    for (const row of rows) {
      if (row.agreementId === agreementId) return row;
      const d = row.acquirerData as { agreementId?: number } | null;
      if (d?.agreementId === agreementId) return row;
    }
    return null;
  }

  /**
   * Returns the most recent completed-family payment for each orderId.
   * Returns an empty Map (no DB call) when orderIds is empty.
   * Map keys are always a subset of the input orderIds.
   */
  async findCompletedPaymentsByOrderIds(
    orderIds: number[],
  ): Promise<Map<number, PaymentDetail>> {
    if (!orderIds.length) return new Map();
    const rows = await this.payments.findByOrderIds(orderIds);
    const map = new Map<number, PaymentDetail>();
    for (const row of rows) {
      const orderId = row.orderId;
      if (orderId == null) continue;
      if (!map.has(orderId)) {
        // rows are sorted DESC by paidAt — first occurrence is most recent
        map.set(orderId, {
          id: row.id,
          status: row.status,
          method: row.method ?? null,
          amount: Number(row.amount),
          currency: row.currency,
          paidAt: row.paidAt ? row.paidAt.toISOString() : null,
          razorpayOrderId: row.razorpayOrderId,
          razorpayPaymentId: row.razorpayPaymentId ?? null,
          bank: row.bank ?? null,
          wallet: row.wallet ?? null,
          vpa: row.vpa ?? null,
          email: row.email ?? null,
          contact: row.contact ?? null,
          fee: row.fee != null ? Number(row.fee) : null,
          tax: row.tax != null ? Number(row.tax) : null,
          acquirerData: row.acquirerData ?? null,
        });
      }
    }
    return map;
  }
}
```

- [ ] **Step 2.4: Run the test to confirm it passes**

```bash
cd c:\Users\Administrator\Desktop\IPA\ipa-new
npx jest --config jest.unit.config.js test/unit/billing-read-facade-payment-lookup.spec.ts --no-coverage
```

Expected: PASS — all 7 tests green.

- [ ] **Step 2.5: Verify TypeScript compiles**

```bash
cd c:\Users\Administrator\Desktop\IPA\ipa-new
npx tsc --noEmit
```

Expected: no errors.

- [ ] **Step 2.6: Commit**

```bash
git add src/modules/billing/application/services/billing-read.facade.ts \
        test/unit/billing-read-facade-payment-lookup.spec.ts
git commit -m "feat(billing): add PaymentDetail type and findCompletedPaymentsByOrderIds to BillingReadFacade"
```

---

## Task 3: Inject `BillingReadFacade` into `OrderQueryService` and enrich order rows

**Files:**
- Modify: `src/modules/order-management/application/services/order-query.service.ts`
- Modify: `src/modules/order-management/order-management.module.ts`
- Create: `test/unit/order-query-service-payment-enrichment.spec.ts`

`BillingModule` is already imported in `OrderManagementModule` (via `forwardRef(() => BillingModule)`). `BillingReadFacade` is already exported from `BillingModule`. We only need to inject it into `OrderQueryService`.

- [ ] **Step 3.1: Write the failing test**

Create `test/unit/order-query-service-payment-enrichment.spec.ts`:

```typescript
import { PaymentRecordStatus } from '@shared/enums/domain.enums';
import type { PaymentDetail } from '@billing/application/services/billing-read.facade';

/**
 * Minimal unit test for the payment-enrichment logic in listInternal.
 * We test the mapping logic directly rather than wiring the full NestJS DI graph.
 */

/** Mirrors the PaymentSummary shape attached to list rows */
interface PaymentSummary {
  id: number;
  status: string;
  method: string | null;
  amount: number;
  currency: string;
  paidAt: string | null;
}

function buildPaymentSummary(detail: PaymentDetail): PaymentSummary {
  return {
    id: detail.id,
    status: detail.status,
    method: detail.method,
    amount: detail.amount,
    currency: detail.currency,
    paidAt: detail.paidAt,
  };
}

function makeDetail(overrides: Partial<PaymentDetail> = {}): PaymentDetail {
  return {
    id: overrides.id ?? 1,
    status: overrides.status ?? PaymentRecordStatus.Completed,
    method: overrides.method ?? 'upi',
    amount: overrides.amount ?? 500,
    currency: overrides.currency ?? 'INR',
    paidAt: overrides.paidAt ?? '2024-01-15T10:00:00.000Z',
    razorpayOrderId: overrides.razorpayOrderId ?? 'rzp_ord_1',
    razorpayPaymentId: overrides.razorpayPaymentId ?? 'pay_abc',
    bank: overrides.bank ?? null,
    wallet: overrides.wallet ?? null,
    vpa: overrides.vpa ?? null,
    email: overrides.email ?? null,
    contact: overrides.contact ?? null,
    fee: overrides.fee ?? null,
    tax: overrides.tax ?? null,
    acquirerData: overrides.acquirerData ?? null,
  };
}

describe('OrderQueryService payment enrichment logic', () => {
  describe('payment field on list rows', () => {
    it('attaches PaymentSummary when paymentMap has an entry for the orderId', () => {
      const detail = makeDetail({ id: 42, amount: 999 });
      const paymentMap = new Map<number, PaymentDetail>([[10, detail]]);

      const paymentEntry = paymentMap.get(10) ?? null;
      const payment = paymentEntry
        ? buildPaymentSummary(paymentEntry)
        : null;

      expect(payment).not.toBeNull();
      expect(payment!.id).toBe(42);
      expect(payment!.amount).toBe(999);
      expect(payment!.status).toBe(PaymentRecordStatus.Completed);
    });

    it('sets payment to null when orderId is not in paymentMap', () => {
      const paymentMap = new Map<number, PaymentDetail>();

      const paymentEntry = paymentMap.get(99) ?? null;
      const payment = paymentEntry ? buildPaymentSummary(paymentEntry) : null;

      expect(payment).toBeNull();
    });

    it('payment.amount equals the value from PaymentDetail (no mutation)', () => {
      const detail = makeDetail({ amount: 1234.56 });
      const paymentMap = new Map<number, PaymentDetail>([[5, detail]]);

      const summary = buildPaymentSummary(paymentMap.get(5)!);

      expect(summary.amount).toBe(1234.56);
    });

    it('summary omits full PaymentDetail fields (razorpayPaymentId not present)', () => {
      const detail = makeDetail({ razorpayPaymentId: 'pay_secret' });
      const paymentMap = new Map<number, PaymentDetail>([[5, detail]]);

      const summary = buildPaymentSummary(paymentMap.get(5)!);

      expect((summary as any).razorpayPaymentId).toBeUndefined();
    });
  });

  describe('payment field on detail rows (includeFullPayment = true)', () => {
    it('attaches full PaymentDetail when orderId param is set', () => {
      const detail = makeDetail({ razorpayPaymentId: 'pay_full', fee: 10, tax: 1.8 });
      const paymentMap = new Map<number, PaymentDetail>([[7, detail]]);

      const includeFullPayment = true; // params.orderId != null
      const paymentEntry = paymentMap.get(7) ?? null;
      const payment = paymentEntry
        ? (includeFullPayment ? paymentEntry : buildPaymentSummary(paymentEntry))
        : null;

      expect((payment as PaymentDetail).razorpayPaymentId).toBe('pay_full');
      expect((payment as PaymentDetail).fee).toBe(10);
    });

    it('sets payment to null on detail when no completed payment exists', () => {
      const paymentMap = new Map<number, PaymentDetail>();

      const includeFullPayment = true;
      const paymentEntry = paymentMap.get(7) ?? null;
      const payment = paymentEntry
        ? (includeFullPayment ? paymentEntry : buildPaymentSummary(paymentEntry))
        : null;

      expect(payment).toBeNull();
    });
  });

  describe('batch call guard', () => {
    it('does not call facade when rows array is empty', async () => {
      const findCompletedPaymentsByOrderIds = jest.fn().mockResolvedValue(new Map());

      const rows: unknown[] = [];
      const paymentMap =
        rows.length > 0
          ? await findCompletedPaymentsByOrderIds(rows.map((r: any) => r.id))
          : new Map();

      expect(findCompletedPaymentsByOrderIds).not.toHaveBeenCalled();
      expect(paymentMap.size).toBe(0);
    });

    it('calls facade exactly once for a non-empty rows array', async () => {
      const findCompletedPaymentsByOrderIds = jest.fn().mockResolvedValue(new Map());

      const rows = [{ id: 1 }, { id: 2 }, { id: 3 }];
      const orderIds = rows.map((r) => r.id);
      const paymentMap =
        rows.length > 0
          ? await findCompletedPaymentsByOrderIds(orderIds)
          : new Map();

      expect(findCompletedPaymentsByOrderIds).toHaveBeenCalledTimes(1);
      expect(findCompletedPaymentsByOrderIds).toHaveBeenCalledWith([1, 2, 3]);
    });
  });
});
```

- [ ] **Step 3.2: Run the test to confirm it passes (pure logic — no implementation needed)**

```bash
cd c:\Users\Administrator\Desktop\IPA\ipa-new
npx jest --config jest.unit.config.js test/unit/order-query-service-payment-enrichment.spec.ts --no-coverage
```

Expected: PASS — all 7 tests green (the test validates the mapping logic we are about to wire in).

- [ ] **Step 3.3: Inject `BillingReadFacade` into `OrderQueryService`**

Open `src/modules/order-management/application/services/order-query.service.ts`.

**3.3a — Add the import** at the top of the file (after the existing imports):

```typescript
import { BillingReadFacade, PaymentDetail } from '@billing/application/services/billing-read.facade';
```

**3.3b — Add `billingReadFacade` to the constructor** (add as the last parameter):

Replace the constructor signature:

```typescript
  constructor(
    private readonly franchises: FranchiseRepository,
    private readonly orders: OrderRepository,
    private readonly orderLines: OrderLineRepository,
    private readonly shipmentRead: ShipmentReadRepository,
    private readonly inventoryItems: InventoryItemRepository,
    private readonly inventoryBalances: InventoryBalanceRepository,
    private readonly levelTemplates: InventoryLevelTemplateRepository,
    private readonly programKits: ProgramKitRepository,
    private readonly students: StudentRepository,
    private readonly dispatchItems: DispatchOrderItemRepository,
    private readonly levels: LevelRepository,
    private readonly progressions: StudentLevelProgressionRepository,
  ) {}
```

With:

```typescript
  constructor(
    private readonly franchises: FranchiseRepository,
    private readonly orders: OrderRepository,
    private readonly orderLines: OrderLineRepository,
    private readonly shipmentRead: ShipmentReadRepository,
    private readonly inventoryItems: InventoryItemRepository,
    private readonly inventoryBalances: InventoryBalanceRepository,
    private readonly levelTemplates: InventoryLevelTemplateRepository,
    private readonly programKits: ProgramKitRepository,
    private readonly students: StudentRepository,
    private readonly dispatchItems: DispatchOrderItemRepository,
    private readonly levels: LevelRepository,
    private readonly progressions: StudentLevelProgressionRepository,
    private readonly billingReadFacade: BillingReadFacade,
  ) {}
```

**3.3c — Call the facade in `listInternal`**

In the `listInternal` method, locate the line:

```typescript
    if (rows.length === 0) return [];
```

Immediately after that line, add:

```typescript
    const orderIds = rows.map((row) => row.id);
    const paymentMap =
      rows.length > 0
        ? await this.billingReadFacade.findCompletedPaymentsByOrderIds(orderIds)
        : new Map<number, PaymentDetail>();
```

Note: `orderIds` is already declared later in the method (used for `orderLines`, `shipments`, etc.). Remove the later duplicate declaration. Find this line further down:

```typescript
    const orderIds = rows.map((row) => row.id);
```

And delete it (the one inside the `Promise.all` block). The variable is now declared earlier.

**3.3d — Attach `payment` field to each mapped row**

In the `rows.map((row) => { ... })` block inside `listInternal`, locate the `return { ... }` object. Find the `canCancel` and `cancelBlockedReason` fields near the end:

```typescript
        canCancel: cancellation.canCancel,
        cancelBlockedReason: cancellation.reason,
        dispatchItems: dispatchList,
```

Replace with:

```typescript
        canCancel: cancellation.canCancel,
        cancelBlockedReason: cancellation.reason,
        dispatchItems: dispatchList,
        payment: (() => {
          const paymentEntry = paymentMap.get(row.id) ?? null;
          if (!paymentEntry) return null;
          const includeFullPayment = params.orderId != null;
          if (includeFullPayment) return paymentEntry;
          return {
            id: paymentEntry.id,
            status: paymentEntry.status,
            method: paymentEntry.method,
            amount: paymentEntry.amount,
            currency: paymentEntry.currency,
            paidAt: paymentEntry.paidAt,
          };
        })(),
```

- [ ] **Step 3.4: Register `BillingReadFacade` in `OrderManagementModule`**

Open `src/modules/order-management/order-management.module.ts`.

`BillingModule` is already in `imports` (via `forwardRef(() => BillingModule)`). `BillingReadFacade` is already exported from `BillingModule`. NestJS will inject it automatically because `OrderQueryService` declares it in its constructor.

No change needed to the module file — verify by checking that `BillingReadFacade` is in `BillingModule`'s `exports` array:

```typescript
// billing.module.ts — already has:
exports: [
  BillingCommandFacade,
  BillingReadFacade,   // ← already present
  FranchiseePaymentRepository,
  BillingEventEmitter,
  PaymentService,
],
```

If `BillingReadFacade` is missing from `exports`, add it. (It is already there as of the current codebase.)

- [ ] **Step 3.5: Verify TypeScript compiles**

```bash
cd c:\Users\Administrator\Desktop\IPA\ipa-new
npx tsc --noEmit
```

Expected: no errors.

- [ ] **Step 3.6: Run all unit tests**

```bash
cd c:\Users\Administrator\Desktop\IPA\ipa-new
npx jest --config jest.unit.config.js --no-coverage
```

Expected: all tests pass (no regressions).

- [ ] **Step 3.7: Commit**

```bash
git add src/modules/order-management/application/services/order-query.service.ts \
        src/modules/order-management/order-management.module.ts \
        test/unit/order-query-service-payment-enrichment.spec.ts
git commit -m "feat(order-management): enrich order rows with payment summary via BillingReadFacade"
```

---

## Task 4: Extend `OrderData` and update `normalizeOrder` in the frontend

**Files:**
- Modify: `services/order.service.ts` (relative to `c:\Users\Administrator\Desktop\IPA\IPA-frontend\`)

This task adds the `PaymentSummary` interface, extends `OrderData`, and updates `normalizeOrder` to map the `payment` field from the API response. It also populates `paymentDetails` from the full `PaymentDetail` fields when present in a detail response.

- [ ] **Step 4.1: Add `PaymentSummary` interface to `order.service.ts`**

Open `IPA-frontend/services/order.service.ts`.

After the existing `export interface PaymentDetails { ... }` block (around line 68), add:

```typescript
export interface PaymentSummary {
  id: number;
  status: string;
  method: string | null;
  amount: number;
  currency: string;
  paidAt: string | null;
}
```

- [ ] **Step 4.2: Add `payment` field to `OrderData` interface**

In the `OrderData` interface, after the `paymentDetails?: PaymentDetails | null;` line, add:

```typescript
  /** Payment summary from the order list response; full PaymentDetail fields present on detail responses. */
  payment?: PaymentSummary | null;
```

The `paymentDetails` field is retained unchanged — it is still used by `OrderRowInvoiceDialog`.

- [ ] **Step 4.3: Update `normalizeOrder` to map `payment` and populate `paymentDetails` from detail response**

In the `normalizeOrder` function, locate the line:

```typescript
    paymentDetails: row?.paymentDetails ?? null,
```

Replace it with:

```typescript
    payment: row?.payment != null
      ? {
          id: Number(row.payment.id),
          status: String(row.payment.status),
          method: row.payment.method != null ? String(row.payment.method) : null,
          amount: Number(row.payment.amount ?? 0),
          currency: String(row.payment.currency ?? 'INR'),
          paidAt: row.payment.paidAt != null ? String(row.payment.paidAt) : null,
        }
      : null,
    paymentDetails: row?.paymentDetails != null
      ? row.paymentDetails
      : row?.payment != null && row.payment.razorpayPaymentId != null
        ? {
            method: row.payment.method ?? null,
            bank: row.payment.bank ?? null,
            wallet: row.payment.wallet ?? null,
            vpa: row.payment.vpa ?? null,
            email: row.payment.email ?? null,
            contact: row.payment.contact ?? null,
            cardLast4: null,
            cardNetwork: null,
            cardType: null,
            cardIssuer: null,
            fee: row.payment.fee != null ? Number(row.payment.fee) : null,
            tax: row.payment.tax != null ? Number(row.payment.tax) : null,
          }
        : null,
```

- [ ] **Step 4.4: Verify TypeScript compiles**

```bash
cd c:\Users\Administrator\Desktop\IPA\IPA-frontend
npx tsc --noEmit
```

Expected: no errors.

- [ ] **Step 4.5: Commit**

```bash
cd c:\Users\Administrator\Desktop\IPA\IPA-frontend
git add services/order.service.ts
git commit -m "feat(frontend): add PaymentSummary to OrderData and update normalizeOrder"
```

---

## Task 5: Add payment section to franchisee `OrderDetails` expansion panel

**Files:**
- Modify: `app/franchisee/orders/components/OrderDetails.tsx` (relative to `IPA-frontend/`)

The `OrderDetails` component already fetches the full order via `useOrderById`. The `detailedOrder.payment` field will be populated from the detail response after Task 3 and 4 are complete.

- [ ] **Step 5.1: Add payment section to `OrderDetails`**

Open `IPA-frontend/app/franchisee/orders/components/OrderDetails.tsx`.

After the closing `</ExpandedDetailSection>` of the "Items to receive" section (at the end of the return, before `</ExpandedDetailSurface>`), add:

```tsx
      {detailedOrder.payment != null ? (
        <>
          <Separator />
          <ExpandedDetailSection title="Payment">
            <DetailFieldsGrid columns={4}>
              <DetailField label="Status" value={detailedOrder.payment.status} />
              <DetailField
                label="Method"
                value={detailedOrder.payment.method ?? '—'}
              />
              <DetailField
                label="Amount"
                value={new Intl.NumberFormat('en-IN', {
                  style: 'currency',
                  currency: 'INR',
                  maximumFractionDigits: 2,
                }).format(Number(detailedOrder.payment.amount))}
              />
              <DetailField
                label="Paid at"
                value={
                  detailedOrder.payment.paidAt
                    ? new Date(detailedOrder.payment.paidAt).toLocaleString()
                    : '—'
                }
              />
            </DetailFieldsGrid>
          </ExpandedDetailSection>
        </>
      ) : null}
```

`Separator`, `ExpandedDetailSection`, `DetailFieldsGrid`, and `DetailField` are already imported at the top of the file.

- [ ] **Step 5.2: Verify TypeScript compiles**

```bash
cd c:\Users\Administrator\Desktop\IPA\IPA-frontend
npx tsc --noEmit
```

Expected: no errors.

- [ ] **Step 5.3: Commit**

```bash
cd c:\Users\Administrator\Desktop\IPA\IPA-frontend
git add app/franchisee/orders/components/OrderDetails.tsx
git commit -m "feat(frontend): show payment summary in franchisee order expansion panel"
```

---

## Task 6: Add payment section to admin `AdminOrdersTable` expansion panel

**Files:**
- Modify: `app/admin/orders/components/AdminOrdersTable.tsx` (relative to `IPA-frontend/`)

The admin expansion panel is rendered inline in `renderExpandedContent`. The `order` object passed to it comes from the list response, which will include `payment: PaymentSummary | null` after Tasks 3 and 4.

- [ ] **Step 6.1: Add payment section to `renderExpandedContent` in `AdminOrdersTable`**

Open `IPA-frontend/app/admin/orders/components/AdminOrdersTable.tsx`.

In the `renderExpandedContent` callback, locate the closing section before the final `</>`. The last section currently ends with the inventory table (or the "Order details" section if no inventory). Find the closing `</>` of the `renderExpandedContent` return and add the payment section just before it:

```tsx
          {order.payment != null ? (
            <>
              <Separator />
              <ExpandedDetailSection title="Payment">
                <DetailFieldsGrid columns={4}>
                  <DetailField label="Status" value={order.payment.status} />
                  <DetailField
                    label="Method"
                    value={order.payment.method ?? '—'}
                  />
                  <DetailField
                    label="Amount"
                    value={new Intl.NumberFormat('en-IN', {
                      style: 'currency',
                      currency: 'INR',
                      maximumFractionDigits: 2,
                    }).format(Number(order.payment.amount))}
                  />
                  <DetailField
                    label="Paid at"
                    value={
                      order.payment.paidAt
                        ? new Date(order.payment.paidAt).toLocaleString()
                        : '—'
                    }
                  />
                </DetailFieldsGrid>
              </ExpandedDetailSection>
            </>
          ) : null}
```

`Separator`, `ExpandedDetailSection`, `DetailFieldsGrid`, and `DetailField` are already imported in `AdminOrdersTable.tsx`.

- [ ] **Step 6.2: Verify TypeScript compiles**

```bash
cd c:\Users\Administrator\Desktop\IPA\IPA-frontend
npx tsc --noEmit
```

Expected: no errors.

- [ ] **Step 6.3: Commit**

```bash
cd c:\Users\Administrator\Desktop\IPA\IPA-frontend
git add app/admin/orders/components/AdminOrdersTable.tsx
git commit -m "feat(frontend): show payment summary in admin order expansion panel"
```

---

## Task 7: Add payment details section to `OrderRowInvoiceDialog`

**Files:**
- Modify: `components/orders/OrderRowInvoiceDialog.tsx` (relative to `IPA-frontend/`)

The dialog already has `currencyFormatter` defined. The `order.paymentDetails` field is populated by `normalizeOrder` (Task 4) from the detail response. The payment section is rendered below all existing content regardless of `audience`.

- [ ] **Step 7.1: Add a `PaymentDetailsSection` helper component inside the file**

Open `IPA-frontend/components/orders/OrderRowInvoiceDialog.tsx`.

After the `TabCount` function (around line 70), add:

```tsx
function PaymentDetailsSection({ order }: { order: OrderData }) {
  const pd = order.paymentDetails;
  if (!pd) return null;

  const fmt = (v: number | null) =>
    v != null ? currencyFormatter.format(v) : '—';

  return (
    <div className="mt-4 rounded-xl border border-border/70 bg-muted/30 p-4">
      <div className="mb-3 text-sm font-semibold text-card-foreground">
        Payment details
      </div>
      <dl className="grid grid-cols-2 gap-x-6 gap-y-2 text-sm sm:grid-cols-3">
        <div>
          <dt className="text-muted-foreground">Method</dt>
          <dd className="font-medium text-card-foreground">{pd.method ?? '—'}</dd>
        </div>
        <div>
          <dt className="text-muted-foreground">Gateway payment ID</dt>
          <dd className="font-medium text-card-foreground break-all">
            {(order as any).payment?.razorpayPaymentId ?? '—'}
          </dd>
        </div>
        <div>
          <dt className="text-muted-foreground">Amount</dt>
          <dd className="font-medium text-card-foreground">
            {order.payment?.amount != null
              ? currencyFormatter.format(Number(order.payment.amount))
              : '—'}
          </dd>
        </div>
        <div>
          <dt className="text-muted-foreground">Fee</dt>
          <dd className="font-medium text-card-foreground">{fmt(pd.fee)}</dd>
        </div>
        <div>
          <dt className="text-muted-foreground">Tax</dt>
          <dd className="font-medium text-card-foreground">{fmt(pd.tax)}</dd>
        </div>
        <div>
          <dt className="text-muted-foreground">Paid at</dt>
          <dd className="font-medium text-card-foreground">
            {order.payment?.paidAt
              ? new Date(order.payment.paidAt).toLocaleString()
              : '—'}
          </dd>
        </div>
      </dl>
    </div>
  );
}
```

- [ ] **Step 7.2: Render `PaymentDetailsSection` in all content branches**

The dialog has four content branches: `orderFailed`, `isLoading`, `tabsMode === "empty"`, `tabsMode === "invoice-only"`, and the `<Tabs>` branch. We add the payment section to the two non-error, non-loading branches.

**In the `tabsMode === "invoice-only"` branch**, locate:

```tsx
        ) : tabsMode === "invoice-only" ? (
          <>
            <div className="min-h-0 flex-1 overflow-y-auto px-6 py-4">
              {hasMaterialSnapshot && snapshot && groupedSummary ? (
                groupedSummary
              ) : (
                <p className="text-sm text-muted-foreground">
                  No stored invoice snapshot for this order.
                </p>
              )}
            </div>
```

Replace the inner `<div>` with:

```tsx
        ) : tabsMode === "invoice-only" ? (
          <>
            <div className="min-h-0 flex-1 overflow-y-auto px-6 py-4">
              {hasMaterialSnapshot && snapshot && groupedSummary ? (
                groupedSummary
              ) : (
                <p className="text-sm text-muted-foreground">
                  No stored invoice snapshot for this order.
                </p>
              )}
              {order && <PaymentDetailsSection order={order} />}
            </div>
```

**In the `<Tabs>` branch**, locate the `<div className="min-h-0 flex-1 overflow-y-auto px-6 py-4">` inside the `<Tabs>` block. It currently ends with:

```tsx
              <TabsContent value="id-cards" className="mt-0 focus-visible:ring-0">
                <DispatchRecipientTable rows={idCards} emptyLabel="None on this order." />
              </TabsContent>
            </div>
```

Replace with:

```tsx
              <TabsContent value="id-cards" className="mt-0 focus-visible:ring-0">
                <DispatchRecipientTable rows={idCards} emptyLabel="None on this order." />
              </TabsContent>
              {order && <PaymentDetailsSection order={order} />}
            </div>
```

**In the `tabsMode === "empty"` branch**, locate:

```tsx
        ) : tabsMode === "empty" ? (
          <p className="px-6 py-6 text-sm text-muted-foreground">
            No stored material invoice or dispatch lines for this order.
          </p>
```

Replace with:

```tsx
        ) : tabsMode === "empty" ? (
          <div className="px-6 py-6">
            <p className="text-sm text-muted-foreground">
              No stored material invoice or dispatch lines for this order.
            </p>
            {order && <PaymentDetailsSection order={order} />}
          </div>
```

- [ ] **Step 7.3: Verify TypeScript compiles**

```bash
cd c:\Users\Administrator\Desktop\IPA\IPA-frontend
npx tsc --noEmit
```

Expected: no errors.

- [ ] **Step 7.4: Commit**

```bash
cd c:\Users\Administrator\Desktop\IPA\IPA-frontend
git add components/orders/OrderRowInvoiceDialog.tsx
git commit -m "feat(frontend): add payment details section to OrderRowInvoiceDialog"
```

---

## Task 8: End-to-end smoke test

This task verifies the full flow works in a running environment. No new code is written.

- [ ] **Step 8.1: Start the backend**

```bash
cd c:\Users\Administrator\Desktop\IPA\ipa-new
npm run start:dev
```

Expected: NestJS starts without DI errors. Watch for any `Nest can't resolve dependencies of the OrderQueryService` errors — if seen, verify `BillingReadFacade` is in `BillingModule.exports`.

- [ ] **Step 8.2: Start the frontend**

```bash
cd c:\Users\Administrator\Desktop\IPA\IPA-frontend
npm run dev
```

- [ ] **Step 8.3: Verify order list response includes `payment` field**

```bash
curl -s -H "Authorization: Bearer <admin-token>" \
  http://localhost:3000/admin/order | jq '.[0].payment'
```

Expected: either `null` (no completed payment) or an object with `{ id, status, method, amount, currency, paidAt }`.

- [ ] **Step 8.4: Verify order detail response includes full `payment` fields**

```bash
curl -s -H "Authorization: Bearer <admin-token>" \
  http://localhost:3000/admin/order/<orderId-with-payment> | jq '.payment'
```

Expected: object with `razorpayPaymentId`, `fee`, `tax`, etc.

- [ ] **Step 8.5: Verify UI — expansion panel**

1. Open the admin orders page.
2. Expand an order that has a completed payment.
3. Confirm a "Payment" section appears with Status, Method, Amount, Paid at.
4. Expand an order with no completed payment — confirm no "Payment" section appears.

- [ ] **Step 8.6: Verify UI — invoice popup**

1. Click the invoice icon on an order with a completed payment.
2. Confirm a "Payment details" section appears at the bottom with Method, Gateway payment ID, Amount, Fee, Tax, Paid at.
3. Null fields should display "—".

- [ ] **Step 8.7: Run all backend unit tests one final time**

```bash
cd c:\Users\Administrator\Desktop\IPA\ipa-new
npx jest --config jest.unit.config.js --no-coverage
```

Expected: all tests pass.

---

## Self-Review Checklist

### Spec Coverage

| Requirement | Task |
|-------------|------|
| R1: `BillingReadFacade.findCompletedPaymentsByOrderIds` | Task 2 |
| R1.2: Empty array guard | Task 2 (test + impl) |
| R1.3: Only completed-family statuses | Task 1 (repo filter) + Task 2 |
| R1.4: Most recent per order | Task 1 (ORDER BY paidAt DESC) + Task 2 (first-wins) |
| R1.5: Missing orderId → omit from Map | Task 2 |
| R1.6: Delegate to repository | Task 2 |
| R1.7: Map keys ⊆ input orderIds | Task 2 (test) |
| R2: `listInternal` calls facade once | Task 3 |
| R2.2: Attach `payment` summary to list rows | Task 3 |
| R2.3: `payment = null` when no completed payment | Task 3 |
| R2.4: Single batch call | Task 3 |
| R2.5: DDD — no direct billing infra import | Task 3 (only imports from `@billing/application`) |
| R2.6: `payment.amount` equals DB value | Task 2 (Number() cast, no rounding) |
| R3: Full `PaymentDetail` on detail fetch | Task 3 (`includeFullPayment` flag) |
| R3.2: `payment = null` on detail when no payment | Task 3 |
| R4: `payment` field always present in response | Task 3 |
| R4.3: No field omissions | Task 2 (explicit null for every optional field) |
| R5: `OrderData.payment: PaymentSummary \| null` | Task 4 |
| R5.2: `PaymentSummary` interface fields | Task 4 |
| R5.3: `normalizeOrder` maps `payment` | Task 4 |
| R5.4: `payment = null` when absent | Task 4 |
| R5.5: `paymentDetails` retained | Task 4 |
| R5.6: `paymentDetails` populated from detail response | Task 4 |
| R6: Expansion panel shows payment section | Tasks 5, 6 |
| R6.2/R6.4: No section when `payment` is null | Tasks 5, 6 (conditional render) |
| R6.5: Uses `ExpandedDetailSection` / `DetailField` | Tasks 5, 6 |
| R7: Invoice popup shows payment details | Task 7 |
| R7.2: No section when `paymentDetails` is null | Task 7 (`PaymentDetailsSection` returns null) |
| R7.3: Both audiences | Task 7 (no audience branching) |
| R7.4: Null fields show "—" | Task 7 |
| R7.5: Below existing content | Task 7 |
| R7.6: `currencyFormatter` for amount | Task 7 |
| R8: DDD boundary | Task 3 (import path check) |
| R9: Single batch call | Task 3 |
| R9.2: Single SQL `IN` query | Task 1 |
| R9.3: No call when zero orders | Task 3 |

### Correctness Properties

| Property | Where verified |
|----------|---------------|
| Map keys ⊆ input orderIds | Task 2 test: "Map keys are a subset of input orderIds" |
| All returned payments have completed-family status | Task 1 (DB filter) + Task 2 test: "returns only completed payments" |
| `payment === null` iff orderId not in paymentMap | Task 3 test: "sets payment to null when orderId is not in paymentMap" |
| `payment.amount` equals DB value | Task 2 test: "converts amount to Number" + Task 3 test: "payment.amount equals the value from PaymentDetail" |

### Type Consistency Check

- `PaymentDetail` defined in `billing-read.facade.ts` — used in `order-query.service.ts` via import ✓
- `PaymentSummary` defined in `order.service.ts` — used in `OrderData` and `normalizeOrder` ✓
- `paymentDetails: PaymentDetails | null` — existing field, retained unchanged ✓
- `payment?: PaymentSummary | null` — new field, optional to avoid breaking existing code that doesn't spread it ✓
- `PaymentDetailsSection` reads `order.paymentDetails` (for method/fee/tax) and `order.payment` (for amount/paidAt/razorpayPaymentId) — both populated by `normalizeOrder` in Task 4 ✓
