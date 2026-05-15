# Flow 08 Repositories: Stock Monitoring, Replenishment, and Cycle Counting

## Purpose

This document defines the minimum repository and read-contract surface needed by Flow 08.

---

## `inventory-management`

### `IInventoryMonitoringRepository`

Minimum methods:

```ts
export interface IInventoryMonitoringRepository {
  findBelowReorderPoint(): Promise<InventoryMonitoringRecord[]>;
  findStaleStockCandidates(): Promise<InventoryMonitoringRecord[]>;
  updateAfterCycleCount(
    session: CycleCountSessionAggregate,
  ): Promise<CycleCountSessionAggregate>;
}
```

### `ICycleCountSessionRepository`

Minimum methods:

```ts
export interface ICycleCountSessionRepository {
  findById(id: number): Promise<CycleCountSessionAggregate | null>;
  create(session: CycleCountSessionAggregate): Promise<CycleCountSessionAggregate>;
  update(session: CycleCountSessionAggregate): Promise<CycleCountSessionAggregate>;
}
```

---

## Read Contract Needed By `procurement`

### `IInventoryReplenishmentReadFacade`

```ts
export interface IInventoryReplenishmentReadFacade {
  getReplenishmentInputs(
    inventoryItemId: number,
  ): Promise<InventoryReplenishmentInputView | null>;
}
```

Why this port is justified:
- procurement needs richer replenishment inputs than the low-stock event alone may carry
- the interaction is read-only

---

## `procurement`

### `IPurchaseOrderRepository`

Minimum methods:

```ts
export interface IPurchaseOrderRepository {
  findOpenDraftBySupplierAndSignal(
    supplierId: number,
    inventoryItemId: number,
  ): Promise<PurchaseOrderAggregate | null>;
  create(order: PurchaseOrderAggregate): Promise<PurchaseOrderAggregate>;
  update(order: PurchaseOrderAggregate): Promise<PurchaseOrderAggregate>;
}
```

---

## Guardrails

- do not let procurement query inventory write tables directly
- do not auto-confirm purchase orders from a monitoring event
- do not force a shared scheduler-owned repository layer
