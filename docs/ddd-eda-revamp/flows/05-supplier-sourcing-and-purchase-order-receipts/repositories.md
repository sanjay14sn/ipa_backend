# Flow 05 Repositories: Supplier Sourcing and Purchase Order Receipts

## Purpose

This document defines the minimum repository and read-contract surface needed by Flow 05.

---

## `procurement`

### `ISupplierRepository`

Minimum methods:

```ts
export interface ISupplierRepository {
  findById(id: number): Promise<SupplierAggregate | null>;
  findByCode(code: string): Promise<SupplierAggregate | null>;
  create(supplier: SupplierAggregate): Promise<SupplierAggregate>;
  update(supplier: SupplierAggregate): Promise<SupplierAggregate>;
}
```

### `IPurchaseOrderRepository`

Minimum methods:

```ts
export interface IPurchaseOrderRepository {
  findById(id: number): Promise<PurchaseOrderAggregate | null>;
  create(order: PurchaseOrderAggregate): Promise<PurchaseOrderAggregate>;
  update(order: PurchaseOrderAggregate): Promise<PurchaseOrderAggregate>;
}
```

---

## Read Contracts Needed By `procurement`

### `IInventoryItemReadFacade`

```ts
export interface IInventoryItemReadFacade {
  getInventoryItemSummary(
    inventoryItemId: number,
  ): Promise<InventoryItemSummaryView | null>;
}
```

Why this port is justified:
- supplier-item sourcing terms need a read-only way to validate inventory item references
- procurement must not import inventory ORM models

---

## `inventory-management`

No synchronous write repository is exposed across the boundary.

`inventory-management` reacts through:
- `procurement.purchase-receipt-posted`

---

## Guardrails

- do not expose inventory write repositories to procurement
- do not force generic CRUD inflation
- do not add a shared `commerce` facade as a substitute for documented contracts
