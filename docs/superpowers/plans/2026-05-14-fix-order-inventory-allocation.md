# Fix Order Inventory Allocation Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Fix order item `reservedQty`/`backorderedQty` never being persisted, and stop using `reservedQty` in inventory balance for availability calculation.

**Architecture:** Two bugs to fix. (1) `OrderRepository.updateAggregate()` uses `bulkCreate`+`updateOnDuplicate` which silently fails on PostgreSQL — missing required NOT NULL columns in the insert payload causes the upsert to do nothing, so order line reserved/backordered stay at 0. Fix by replacing with direct per-row `update()`. (2) `InventoryBalanceAggregate.allocateForPaidOrder()` uses `reservedQty` for availability — user wants this ignored; availability = `onHandQty`, only `onOrderQty` gets incremented.

**Tech Stack:** NestJS, Sequelize v7 alpha.48, PostgreSQL, TypeScript

---

## File Map

| File | Responsibility | Action |
|------|---------------|--------|
| `src/modules/order-management/infrastructure/repositories/order.repository.ts:100-119` | Persists order aggregate + order lines to DB | **MODIFY** — replace `bulkCreate`+`updateOnDuplicate` with per-row `OrderLineRecord.update()` |
| `src/modules/inventory-management/domain/entities/inventory-balance.aggregate.ts:27-94` | Domain logic for inventory availability, allocation, reservation | **MODIFY** — `allocateForPaidOrder()`: use `onHandQty` as available (not `onHandQty - reservedQty`), stop incrementing `reservedQty`. `availableQty()`: return `onHandQty`. `reserveFromAvailable()`: stop incrementing `reservedQty`. `release()`: no-op (return self unchanged). |
| `src/modules/inventory-management/application/services/release-cancelled-order.service.ts:24` | Releases reserved stock when order cancelled | **MODIFY** — remove the `.release(item.reservedQty)` call since reservedQty is no longer tracked |
| `src/modules/inventory-management/application/services/run-stock-monitoring.service.ts:19` | Checks stock levels for reorder alerts | **MODIFY** — change `availableQty` calculation from `onHandQty - reservedQty` to just `onHandQty` |
| `src/modules/inventory-management/application/services/inventory-query.service.ts:771` | Returns inventory summary data | **MODIFY** — change `availableQty` calculation from `onHandQty - reservedQty` to just `onHandQty` |

---

### Task 1: Fix `OrderRepository.updateAggregate()` — order line persistence

**Files:**
- Modify: `src/modules/order-management/infrastructure/repositories/order.repository.ts:100-119`

This is the critical bug. The `bulkCreate` with `updateOnDuplicate` silently fails because the insert payload only contains `id, reservedQty, backorderedQty, fulfilledQty` — missing the NOT NULL columns `orderId`, `inventoryItemId`, `quantity`. PostgreSQL's `ON CONFLICT DO UPDATE` requires a valid insert row. The fix is to use direct `update()` calls per line.

- [ ] **Step 1: Replace bulkCreate with per-row update in `updateAggregate`**

In `src/modules/order-management/infrastructure/repositories/order.repository.ts`, replace lines 100–119 with:

```typescript
  async updateAggregate(order: OrderAggregate, options?: { transaction?: Transaction }) {
    const props = order.toProps();
    await super.update({ id: props.id } as any, OrderMapper.toPersistence(order) as any, options);
    const linesToUpdate = props.lines.filter((line) => line.id);
    if (linesToUpdate.length > 0) {
      await Promise.all(
        linesToUpdate.map((line) =>
          OrderLineRecord.update(
            {
              reservedQty: line.reservedQty,
              backorderedQty: line.backorderedQty,
              fulfilledQty: line.fulfilledQty,
            } as any,
            {
              where: { id: line.id! },
              transaction: options?.transaction,
            } as any,
          ),
        ),
      );
    }
    return this.findAggregateById(props.id!);
  }
```

What changed:
- Removed `OrderLineRecord.bulkCreate(...)` with `updateOnDuplicate`
- Replaced with `Promise.all` of `OrderLineRecord.update(...)` per line
- Each `update` targets `WHERE id = line.id` and only sets the three mutable columns
- `transaction` is passed through properly

- [ ] **Step 2: Verify the build compiles**

Run:
```bash
cd c:\Users\Administrator\Desktop\IPA\ipa-new && npx tsc --noEmit --pretty 2>&1 | head -30
```
Expected: No errors in `order.repository.ts`

- [ ] **Step 3: Commit**

```bash
cd c:\Users\Administrator\Desktop\IPA\ipa-new
git add src/modules/order-management/infrastructure/repositories/order.repository.ts
git commit -m "fix(order): replace bulkCreate+updateOnDuplicate with per-row update for order lines"
```

---

### Task 2: Simplify `InventoryBalanceAggregate` — stop using `reservedQty`

**Files:**
- Modify: `src/modules/inventory-management/domain/entities/inventory-balance.aggregate.ts:27-102`

The user says "ignore the reserve qty completely no need its use case." We change all methods to stop reading or writing `reservedQty`. Availability becomes just `onHandQty`. Only `onOrderQty` is incremented/decremented to track orders.

- [ ] **Step 1: Update `availableQty()` method**

In `src/modules/inventory-management/domain/entities/inventory-balance.aggregate.ts`, replace lines 27–29:

**Before:**
```typescript
  availableQty() {
    return this.props.onHandQty - this.props.reservedQty;
  }
```

**After:**
```typescript
  availableQty() {
    return this.props.onHandQty;
  }
```

- [ ] **Step 2: Update `allocateForPaidOrder()` method**

Replace lines 31–52:

**Before:**
```typescript
  allocateForPaidOrder(orderedQty: number): {
    balance: InventoryBalanceAggregate;
    shelfCommittedQty: number;
    shortQty: number;
  } {
    InventoryBalanceValidator.assertNonNegative(orderedQty, 'orderedQty');
    if (orderedQty === 0) {
      throw new ErrorException(
        'BAD_REQUEST',
        'orderedQty must be positive',
      );
    }
    const free = Math.max(0, this.props.onHandQty - this.props.reservedQty);
    const shelfCommittedQty = Math.min(orderedQty, free);
    const shortQty = orderedQty - shelfCommittedQty;
    const balance = new InventoryBalanceAggregate({
      ...this.props,
      reservedQty: this.props.reservedQty + shelfCommittedQty,
      onOrderQty: this.props.onOrderQty + orderedQty,
    });
    return { balance, shelfCommittedQty, shortQty };
  }
```

**After:**
```typescript
  allocateForPaidOrder(orderedQty: number): {
    balance: InventoryBalanceAggregate;
    shelfCommittedQty: number;
    shortQty: number;
  } {
    InventoryBalanceValidator.assertNonNegative(orderedQty, 'orderedQty');
    if (orderedQty === 0) {
      throw new ErrorException(
        'BAD_REQUEST',
        'orderedQty must be positive',
      );
    }
    const available = Math.max(0, this.props.onHandQty);
    const shelfCommittedQty = Math.min(orderedQty, available);
    const shortQty = orderedQty - shelfCommittedQty;
    const balance = new InventoryBalanceAggregate({
      ...this.props,
      onOrderQty: this.props.onOrderQty + orderedQty,
    });
    return { balance, shelfCommittedQty, shortQty };
  }
```

What changed:
- `free` renamed to `available`, computed from `onHandQty` only (no `reservedQty` subtraction)
- New balance no longer increments `reservedQty` — only `onOrderQty`

- [ ] **Step 3: Update `reserveFromAvailable()` method**

This is called by `ReplenishBackordersAfterStockReceivedService` (line 70) to convert backordered items to reserved when new stock arrives. Since we don't track `reservedQty` anymore, this method should still check `onHandQty` for availability but NOT increment `reservedQty`.

Replace lines 77–94:

**Before:**
```typescript
  reserveFromAvailable(units: number): {
    balance: InventoryBalanceAggregate;
    reservedDelta: number;
  } {
    InventoryBalanceValidator.assertNonNegative(units, 'units');
    const availableFree = Math.max(0, this.availableQty());
    const reservedDelta = Math.min(units, availableFree);
    if (reservedDelta === 0) {
      return { balance: this, reservedDelta: 0 };
    }
    return {
      balance: new InventoryBalanceAggregate({
        ...this.props,
        reservedQty: this.props.reservedQty + reservedDelta,
      }),
      reservedDelta,
    };
  }
```

**After:**
```typescript
  reserveFromAvailable(units: number): {
    balance: InventoryBalanceAggregate;
    reservedDelta: number;
  } {
    InventoryBalanceValidator.assertNonNegative(units, 'units');
    const availableFree = Math.max(0, this.availableQty());
    const reservedDelta = Math.min(units, availableFree);
    if (reservedDelta === 0) {
      return { balance: this, reservedDelta: 0 };
    }
    return {
      balance: this,
      reservedDelta,
    };
  }
```

What changed: no longer creates a new aggregate with incremented `reservedQty` — just returns `this` (balance unchanged) with the `reservedDelta` for the caller to use when updating order items.

- [ ] **Step 4: Update `release()` method**

This is called by `ReleaseCancelledOrderService` (line 24) to release reserved stock on cancellation. Since we don't track `reservedQty` anymore, this becomes a no-op that returns `this`.

Replace lines 96–102:

**Before:**
```typescript
  release(quantity: number) {
    InventoryBalanceValidator.assertNonNegative(quantity, 'quantity');
    return new InventoryBalanceAggregate({
      ...this.props,
      reservedQty: Math.max(this.props.reservedQty - quantity, 0),
    });
  }
```

**After:**
```typescript
  release(quantity: number) {
    InventoryBalanceValidator.assertNonNegative(quantity, 'quantity');
    return this;
  }
```

What changed: no longer decrements `reservedQty` — returns self unchanged. The `reduceOnOrderBy` call that follows in `ReleaseCancelledOrderService` still handles `onOrderQty` decrement.

- [ ] **Step 5: Verify the build compiles**

Run:
```bash
cd c:\Users\Administrator\Desktop\IPA\ipa-new && npx tsc --noEmit --pretty 2>&1 | head -30
```
Expected: No errors in `inventory-balance.aggregate.ts`

- [ ] **Step 6: Commit**

```bash
cd c:\Users\Administrator\Desktop\IPA\ipa-new
git add src/modules/inventory-management/domain/entities/inventory-balance.aggregate.ts
git commit -m "fix(inventory): stop using reservedQty for availability, only track onOrderQty"
```

---

### Task 3: Update `run-stock-monitoring.service.ts` — align availability calculation

**Files:**
- Modify: `src/modules/inventory-management/application/services/run-stock-monitoring.service.ts:19`

- [ ] **Step 1: Fix availability calculation**

In `src/modules/inventory-management/application/services/run-stock-monitoring.service.ts`, replace line 19:

**Before:**
```typescript
      const availableQty = balance.onHandQty - balance.reservedQty;
```

**After:**
```typescript
      const availableQty = balance.onHandQty;
```

- [ ] **Step 2: Commit**

```bash
cd c:\Users\Administrator\Desktop\IPA\ipa-new
git add src/modules/inventory-management/application/services/run-stock-monitoring.service.ts
git commit -m "fix(inventory): align stock monitoring availability with new calculation"
```

---

### Task 4: Update `inventory-query.service.ts` — align availability calculation

**Files:**
- Modify: `src/modules/inventory-management/application/services/inventory-query.service.ts:771`

- [ ] **Step 1: Fix availability calculation**

In `src/modules/inventory-management/application/services/inventory-query.service.ts`, replace line 771:

**Before:**
```typescript
        availableQty: onHandQty - reservedQty,
```

**After:**
```typescript
        availableQty: onHandQty,
```

- [ ] **Step 2: Verify the build compiles**

Run:
```bash
cd c:\Users\Administrator\Desktop\IPA\ipa-new && npx tsc --noEmit --pretty 2>&1 | head -30
```
Expected: No errors

- [ ] **Step 3: Commit**

```bash
cd c:\Users\Administrator\Desktop\IPA\ipa-new
git add src/modules/inventory-management/application/services/inventory-query.service.ts
git commit -m "fix(inventory): align query service availability with new calculation"
```

---

### Task 5: Update `release-cancelled-order.service.ts` — skip release since reservedQty unused

**Files:**
- Modify: `src/modules/inventory-management/application/services/release-cancelled-order.service.ts:17-28`

Since `release()` is now a no-op, we can simplify this service to skip the release and only reduce `onOrderQty`.

- [ ] **Step 1: Simplify the execute method**

In `src/modules/inventory-management/application/services/release-cancelled-order.service.ts`, replace lines 17–28:

**Before:**
```typescript
  async execute(event: OrderManagementOrderCancelledEvent) {
    for (const item of event.items) {
      const balance = await this.balances.findByItemAndLocation(
        item.inventoryItemId,
        1,
      );
      if (!balance) continue;
      const afterRelease = balance.release(item.reservedQty);
      await this.balances.updateAggregate(
        afterRelease.reduceOnOrderBy(Math.max(0, item.orderedQty)),
      );
    }
```

**After:**
```typescript
  async execute(event: OrderManagementOrderCancelledEvent) {
    for (const item of event.items) {
      const balance = await this.balances.findByItemAndLocation(
        item.inventoryItemId,
        1,
      );
      if (!balance) continue;
      await this.balances.updateAggregate(
        balance.reduceOnOrderBy(Math.max(0, item.orderedQty)),
      );
    }
```

What changed: removed the `.release(item.reservedQty)` call — we go straight from `balance` to `reduceOnOrderBy`.

- [ ] **Step 2: Verify the build compiles**

Run:
```bash
cd c:\Users\Administrator\Desktop\IPA\ipa-new && npx tsc --noEmit --pretty 2>&1 | head -30
```
Expected: No errors

- [ ] **Step 3: Commit**

```bash
cd c:\Users\Administrator\Desktop\IPA\ipa-new
git add src/modules/inventory-management/application/services/release-cancelled-order.service.ts
git commit -m "fix(inventory): remove release() call since reservedQty is no longer tracked"
```

---

### Task 6: End-to-end verification

- [ ] **Step 1: Start the dev server**

```bash
cd c:\Users\Administrator\Desktop\IPA\ipa-new && npm run start:dev
```
Expected: Server starts without errors

- [ ] **Step 2: Manual test — place an order with items that have full stock**

Place a student level order. After order creation:
- Check `order_items` table: `reservedQty` should equal `quantity` for each line, `backorderedQty` should be `0`
- Check `orders` table: `allocationStatus` should be `ALLOCATED`, `fulfillmentStatus` should be `READY_TO_SHIP`
- Check `inventory_balances` table: `onOrderQty` should have incremented by the ordered quantity. `reservedQty` should NOT have changed.

- [ ] **Step 3: Manual test — place an order with items that have no stock**

Place an order including items with `onHandQty = 0` in `inventory_balances`.
- Check `order_items` table: `reservedQty` should be `0`, `backorderedQty` should equal `quantity`
- Check `orders` table: `allocationStatus` should be `BACKORDERED`, `fulfillmentStatus` should be `BACKORDERED`
- Check `inventory_balances` table: `onOrderQty` should have incremented

- [ ] **Step 4: Manual test — place an order with partial stock**

Place an order where an item has `onHandQty = 2` but order requests `quantity = 4`.
- Check `order_items` table: `reservedQty` should be `2`, `backorderedQty` should be `2`
- Check `orders` table: `allocationStatus` should be `BACKORDERED`
- Check `inventory_balances` table: `onOrderQty` should have incremented by `4`

- [ ] **Step 5: Final commit**

```bash
cd c:\Users\Administrator\Desktop\IPA\ipa-new
git log --oneline -5
```
Expected: 5 commits from this plan visible in the log
