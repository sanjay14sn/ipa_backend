# procurement Bounded Context

## 1. Purpose

`procurement` owns inbound supply and supplier relationship management for inventory-backed items.

It is the single source of truth for:
- supplier master records
- supplier-to-item sourcing terms
- purchase order lifecycle
- purchase receipts and receipt variance records
- replenishment draft creation

Target location:

```text
src/modules/procurement/
```

---

## 2. Responsibilities

`procurement` is responsible for:
- creating and maintaining suppliers
- defining sourcing terms for supplier-item relationships
- creating and confirming purchase orders
- posting purchase receipts and receipt variance
- creating replenishment draft purchase orders from inventory signals

Only `procurement` may:
- mutate supplier records
- mutate purchase order and purchase receipt records
- decide purchase order status transitions
- publish procurement-owned receipt and replenishment events

---

## 3. Out of Scope

The following are out of scope for `procurement`:
- stock balance ownership
- reservation ownership
- paid order allocation ownership
- shipment execution ownership
- outbound communication ownership

`procurement` records supply facts and publishes them. `inventory-management` applies stock truth.

---

## 4. Ubiquitous Language

### Supplier
The upstream vendor that can supply one or more inventory items.

### Supplier Item Term
The sourcing relationship between one supplier and one inventory item.

### Purchase Order
The procurement commitment to buy inventory from a supplier.

### Purchase Receipt
The record of stock physically received against a purchase order.

### Receipt Variance
The difference between ordered and received or rejected quantities.

### Replenishment Draft
A system-generated draft purchase order proposed from inventory signals.

---

## 5. Aggregate Roots and Entities

### Aggregate Roots

#### `SupplierAggregate`
Owns:
- supplier identity
- supplier code
- supplier status
- sourcing terms

#### `PurchaseOrderAggregate`
Owns:
- purchase order identity
- supplier linkage
- line items
- order status
- receipt posting decisions
- pending domain events

### Child Entities

#### `SupplierItemTermEntity`
Represents supplier-specific cost, lead time, MOQ, and case pack for one inventory item.

#### `PurchaseOrderLineEntity`
Represents one ordered item line.

#### `PurchaseReceiptLineEntity`
Represents one received line and its variance details.

---

## 6. Value Objects

### `SupplierCode`
Encapsulates stable supplier identity.

### `PurchaseOrderStatus`
Encapsulates:
- `draft`
- `confirmed`
- `partially-received`
- `received`
- `cancelled`

### `LeadTimeDays`
Encapsulates non-negative lead time rules.

### `MoneyAmount`
Encapsulates procurement-side money precision and currency.

---

## 7. Domain Events Published

### Required business events
- `procurement.purchase-receipt-posted`
- `procurement.replenishment-draft-created`

Minimum payload fields should include:
- `eventId`
- `correlationId`
- `occurredAt`
- supplier and purchase order identifiers
- received or suggested quantities relevant to the event

---

## 8. Domain Events Subscribed

Required subscribed business events:
- `inventory-management.stock-below-reorder-point-detected`

Optional later subscribed events:
- `inventory-management.cycle-count-variance-detected`

Subscription rules:
- replenishment creation is idempotent
- procurement creates draft records only; it does not auto-confirm purchase orders from external events

---

## 9. State Model

### Primary state owners
- `SupplierAggregate`
- `PurchaseOrderAggregate`

### Supplier state
- `active`
- `inactive`

### Purchase order state
- `draft`
- `confirmed`
- `partially-received`
- `received`
- `cancelled`

### Important rules
- only confirmed purchase orders can accept receipts
- draft replenishment records remain editable by admins before confirmation
- procurement receipt posting does not mutate inventory tables directly

---

## 10. Repository Interfaces

All repository interfaces live in:

```text
src/modules/procurement/domain/interfaces/
```

### `ISupplierRepository`

```ts
export interface ISupplierRepository {
  findById(id: number): Promise<SupplierAggregate | null>;
  findByCode(code: string): Promise<SupplierAggregate | null>;
  create(supplier: SupplierAggregate): Promise<SupplierAggregate>;
  update(supplier: SupplierAggregate): Promise<SupplierAggregate>;
}
```

### `IPurchaseOrderRepository`

```ts
export interface IPurchaseOrderRepository {
  findById(id: number): Promise<PurchaseOrderAggregate | null>;
  create(order: PurchaseOrderAggregate): Promise<PurchaseOrderAggregate>;
  update(order: PurchaseOrderAggregate): Promise<PurchaseOrderAggregate>;
}
```

### Read-only query ports

```ts
export interface IInventoryItemReadFacade {
  getInventoryItemSummary(
    inventoryItemId: number,
  ): Promise<InventoryItemSummaryView | null>;
}

export interface IInventoryReplenishmentReadFacade {
  getReplenishmentInputs(
    inventoryItemId: number,
  ): Promise<InventoryReplenishmentInputView | null>;
}
```

---

## 11. Application Services

All application services live in:

```text
src/modules/procurement/application/services/
```

Required service set:
- `create-supplier.service.ts`
- `update-supplier.service.ts`
- `manage-supplier-item-terms.service.ts`
- `create-purchase-order.service.ts`
- `confirm-purchase-order.service.ts`
- `post-purchase-receipt.service.ts`
- `create-replenishment-draft.service.ts`

Required listener set:
- `stock-below-reorder-point-detected.listener.ts`

---

## 12. DTOs

All DTOs live in:

```text
src/modules/procurement/application/dto/
```

Required DTOs:
- `create-supplier.dto.ts`
- `update-supplier.dto.ts`
- `replace-supplier-item-terms.dto.ts`
- `create-purchase-order.dto.ts`
- `confirm-purchase-order.dto.ts`
- `post-purchase-receipt.dto.ts`
- `purchase-order-response.dto.ts`

---

## 13. Controller Contract

Controllers live in:

```text
src/modules/procurement/controllers/
```

Auth-split controller files used by the current documented flow set:
- `admin-auth.controller.ts`

Controller rules:
- procurement routes stay inside the owning context
- controllers stay thin and delegate to application services
- controllers must not update inventory balances directly

---

## 14. Persistence Models

All persistence models live in:

```text
src/modules/procurement/infrastructure/persistence/
```

Required models:
- `supplier.model.ts`
- `supplier-item-term.model.ts`
- `purchase-order.model.ts`
- `purchase-order-line.model.ts`
- `purchase-receipt.model.ts`
- `purchase-receipt-line.model.ts`

Target tables:
- `suppliers`
- `supplier_item_terms`
- `purchase_orders`
- `purchase_order_lines`
- `purchase_receipts`
- `purchase_receipt_lines`

Durable outbox handling is required for procurement-owned business events.

---

## 15. Mappers

All mappers live in:

```text
src/modules/procurement/infrastructure/mappers/
```

Required mappers:
- `supplier.mapper.ts`
- `purchase-order.mapper.ts`

---

## 16. Validators

All validators live in:

```text
src/modules/procurement/domain/validators/
```

Required validators:
- `supplier.validator.ts`
- `purchase-order.validator.ts`

---

## 17. Errors

Context errors live in:

```text
src/modules/procurement/procurement.errors.ts
```

Required errors:
- `SupplierNotFoundError`
- `DuplicateSupplierCodeError`
- `PurchaseOrderNotFoundError`
- `PurchaseOrderNotReceivableError`
- `PurchaseReceiptVarianceError`

---

## 18. Required Source Tree

```text
src/modules/procurement/
|-- application/
|   |-- dto/
|   |-- services/
|   `-- listeners/
|-- controllers/
|   `-- admin-auth.controller.ts
|-- domain/
|   |-- entities/
|   |-- value-objects/
|   |-- interfaces/
|   |-- events/
|   `-- validators/
|-- infrastructure/
|   |-- persistence/
|   |-- repositories/
|   |-- mappers/
|   `-- gateways/
|-- procurement.module.ts
`-- procurement.errors.ts
```

---

## 19. File-by-File Responsibilities

- `supplier.aggregate.ts`: supplier lifecycle and sourcing term rules
- `purchase-order.aggregate.ts`: purchase order lifecycle and receipt posting rules
- `i-supplier.repository.ts`: supplier persistence contract
- `i-purchase-order.repository.ts`: purchase order persistence contract
- `i-inventory-item-read-facade.ts`: inventory item read contract
- `i-inventory-replenishment-read-facade.ts`: replenishment input read contract
- `post-purchase-receipt.service.ts`: receipt orchestration and outbox handoff
- `create-replenishment-draft.service.ts`: low-stock draft creation orchestration
- `controllers/admin-auth.controller.ts`: thin procurement HTTP adapter
- `procurement.module.ts`: Nest wiring only

---

## 20. Related Flows

- `05-supplier-sourcing-and-purchase-order-receipts`
- `08-stock-monitoring-replenishment-and-cycle-counting`

---

## 21. Anti-Patterns Forbidden

- letting procurement mutate inventory balances directly
- letting order or fulfillment workflows own supplier truth
- auto-confirming replenishment drafts without an explicit admin action
- publishing procurement events before persistence succeeds
- adding new procurement ownership to `src/contexts/*`, `src/modules/commerce`, or `src/modules/operations`
