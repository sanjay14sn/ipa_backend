# inventory-management Bounded Context

## 1. Purpose

`inventory-management` owns stock truth for saleable and operational items used across the business.

It is the single source of truth for:
- inventory item master records
- location-aware stock balances
- stock reservations
- immutable stock movements
- cycle counts and stock variance decisions
- reorder thresholds and inventory health state
- level and program-linked inventory templates
- CI training-level inventory templates

Target location:

```text
src/modules/inventory-management/
```

---

## 2. Responsibilities

`inventory-management` is responsible for:
- creating and maintaining inventory items
- assigning canonical SKU identity and preserving item code and ISO code references
- tracking on-hand, reserved, and on-order quantities by location
- deciding whether paid order demand is allocated or backordered
- releasing stock after order cancellation
- applying stock increases after procurement receipts
- detecting low stock and cycle count variance
- maintaining curriculum and level item templates used by downstream workflows

Only `inventory-management` may:
- mutate inventory balances
- create stock reservations
- write stock movement ledger records
- decide allocation and backorder outcomes
- publish inventory-owned stock and monitoring events

---

## 3. Out of Scope

The following are out of scope for `inventory-management`:
- supplier master ownership
- purchase order ownership
- payment capture ownership
- order pricing ownership
- shipment execution ownership
- outbound communications ownership

`inventory-management` reacts to demand and supply facts; it does not own those upstream workflows.

---

## 4. Ubiquitous Language

### Inventory Item
One distinct stock-tracked record with a canonical SKU and optional reference codes.

### Inventory Location
One physical stock-holding location, starting with `MAIN_WH`.

### Inventory Balance
The quantity summary for one item at one location.

### Reservation
A quantity set aside for a specific paid order demand.

### Available Quantity
`onHandQty - reservedQty`.

### Backorder
The outcome where paid order demand cannot be fully reserved yet.

### Stock Movement
An immutable ledger entry describing one stock change or reservation change.

### Level Template
The item and default quantity relationship used by academic levels or curriculum-driven kits.

### CI Training Level Template
The item and default quantity relationship used by program-scoped CI training levels.

### Cycle Count
A controlled physical count used to reconcile system stock with actual stock.

---

## 5. Aggregate Roots and Entities

### Aggregate Roots

#### `InventoryItemAggregate`
Owns:
- inventory item identity
- canonical SKU
- item code and ISO code references
- lifecycle state
- inventory type
- reorder settings
- pending domain events

#### `InventoryBalanceAggregate`
Owns:
- item-location stock balance
- reservation totals
- on-order totals
- weighted average cost
- allocation and release decisions
- pending domain events

#### `CycleCountSessionAggregate`
Owns:
- one count session
- count lines
- approved variance decisions
- pending domain events

### Child Entities

#### `InventoryReservationEntity`
Represents reserved quantity linked to one order line demand.

#### `LevelTemplateEntity`
Represents one level-to-item default quantity relationship.

#### `CycleCountLineEntity`
Represents one counted line inside a cycle count session.

---

## 6. Value Objects

### `InventoryLifecycleStatus`
Encapsulates:
- `active`
- `obsolete`
- `discontinued`

### `InventoryType`
Encapsulates:
- `saleable`
- `packaging`
- `marketing`
- `admin-consumable`

### `StockQuantity`
Encapsulates non-negative quantity rules.

### `WeightedAverageCost`
Encapsulates cost precision and update rules after receipt posting.

### `ReorderPolicy`
Encapsulates reorder point, safety stock, and review cycle settings.

---

## 7. Domain Events Published

### Required business events
- `inventory-management.order-allocated`
- `inventory-management.order-backordered`
- `inventory-management.stock-released`
- `inventory-management.stock-received`
- `inventory-management.stock-below-reorder-point-detected`
- `inventory-management.cycle-count-variance-detected`

Minimum payload fields across these events should include:
- `eventId`
- `correlationId`
- `occurredAt`
- aggregate-specific identifiers
- quantities relevant to the event

---

## 8. Domain Events Subscribed

Required subscribed business events:
- `order-management.order-paid`
- `order-management.order-cancelled`
- `procurement.purchase-receipt-posted`

Subscription rules:
- event handling must be idempotent
- stock mutation happens only inside `inventory-management`
- subscribed events must be applied only after the source context persistence succeeds

---

## 9. State Model

### Primary state owners
- `InventoryItemAggregate`
- `InventoryBalanceAggregate`
- `CycleCountSessionAggregate`

### Inventory item lifecycle
- `active`
- `obsolete`
- `discontinued`

### Cycle count lifecycle
- `draft`
- `counted`
- `approved`
- `cancelled`

### Important rules
- stock truth is derived from inventory balances plus reservations, not from order rows
- weighted average cost changes only through receipt or approved reconciliation logic
- a full order is allocatable only when all required quantities can be reserved

---

## 10. Repository Interfaces

All repository interfaces live in:

```text
src/modules/inventory-management/domain/interfaces/
```

### `IInventoryItemRepository`

```ts
export interface IInventoryItemRepository {
  findById(id: number): Promise<InventoryItemAggregate | null>;
  findBySku(sku: string): Promise<InventoryItemAggregate | null>;
  create(item: InventoryItemAggregate): Promise<InventoryItemAggregate>;
  update(item: InventoryItemAggregate): Promise<InventoryItemAggregate>;
}
```

### `IInventoryBalanceRepository`

```ts
export interface IInventoryBalanceRepository {
  findByItemAndLocation(
    inventoryItemId: number,
    locationId: number,
  ): Promise<InventoryBalanceAggregate | null>;
  reserveForOrder(input: ReserveInventoryInput): Promise<InventoryBalanceAggregate>;
  releaseForOrder(input: ReleaseInventoryInput): Promise<InventoryBalanceAggregate>;
  applyReceipt(input: ApplyReceiptInput): Promise<InventoryBalanceAggregate>;
}
```

### `IInventoryLevelTemplateRepository`

```ts
export interface IInventoryLevelTemplateRepository {
  replaceForLevel(
    levelId: number,
    templates: LevelTemplateEntity[],
  ): Promise<void>;
  findByLevelId(levelId: number): Promise<LevelTemplateEntity[]>;
}
```

### `IInventoryReservationRepository`

```ts
export interface IInventoryReservationRepository {
  findByOrderId(orderId: number): Promise<InventoryReservationEntity[]>;
  createMany(
    reservations: InventoryReservationEntity[],
  ): Promise<InventoryReservationEntity[]>;
  releaseByOrderId(orderId: number): Promise<void>;
}
```

### `IInventoryMonitoringRepository`

```ts
export interface IInventoryMonitoringRepository {
  findBelowReorderPoint(): Promise<InventoryMonitoringRecord[]>;
  findStaleStockCandidates(): Promise<InventoryMonitoringRecord[]>;
}
```

### `ICycleCountSessionRepository`

```ts
export interface ICycleCountSessionRepository {
  findById(id: number): Promise<CycleCountSessionAggregate | null>;
  create(session: CycleCountSessionAggregate): Promise<CycleCountSessionAggregate>;
  update(session: CycleCountSessionAggregate): Promise<CycleCountSessionAggregate>;
}
```

### Read-only query ports

```ts
export interface ILevelReadFacade {
  getLevelSummary(levelId: number): Promise<LevelSummaryView | null>;
}

export interface IProgramReadFacade {
  getProgramSummary(programId: number): Promise<ProgramSummaryView | null>;
}
```

These ports are allowed because they are read-only and cheaper than forcing a projection for the current flow set.

---

## 11. Application Services

All application services live in:

```text
src/modules/inventory-management/application/services/
```

Required service set:
- `create-inventory-item.service.ts`
- `update-inventory-item.service.ts`
- `manage-level-templates.service.ts`
- `allocate-paid-order.service.ts`
- `release-cancelled-order.service.ts`
- `apply-procurement-receipt.service.ts`
- `create-cycle-count-session.service.ts`
- `approve-cycle-count-variance.service.ts`
- `run-stock-monitoring.service.ts`

Required listener set:
- `order-paid.listener.ts`
- `order-cancelled.listener.ts`
- `purchase-receipt-posted.listener.ts`

---

## 12. DTOs

All DTOs live in:

```text
src/modules/inventory-management/application/dto/
```

Required DTOs:
- `create-inventory-item.dto.ts`
- `update-inventory-item.dto.ts`
- `replace-level-templates.dto.ts`
- `inventory-item-response.dto.ts`
- `inventory-balance-response.dto.ts`
- `create-cycle-count-session.dto.ts`

---

## 13. Controller Contract

Controllers live in:

```text
src/modules/inventory-management/controllers/
```

Auth-split controller files used by the current documented flow set:
- `admin-auth.controller.ts`

Controller rules:
- keep inventory HTTP routes inside the owning context
- controllers stay thin and delegate to application services
- controllers must not query ORM models directly
- controllers must not mutate orders, procurement, or fulfillment storage

---

## 14. Persistence Models

All persistence models live in:

```text
src/modules/inventory-management/infrastructure/persistence/
```

Required models:
- `inventory-item.model.ts`
- `inventory-location.model.ts`
- `inventory-balance.model.ts`
- `inventory-reservation.model.ts`
- `stock-movement.model.ts`
- `inventory-level-template.model.ts`
- `inventory-ci-training-level-template.model.ts`
- `cycle-count-session.model.ts`
- `cycle-count-line.model.ts`

Target tables:
- `inventory_items`
- `inventory_locations`
- `inventory_balances`
- `inventory_reservations`
- `stock_movements`
- `inventory_level_templates`
- `inventory_ci_training_level_templates`
- `cycle_count_sessions`
- `cycle_count_lines`

Durable outbox handling is required for inventory-owned business events.

---

## 15. Mappers

All mappers live in:

```text
src/modules/inventory-management/infrastructure/mappers/
```

Required mappers:
- `inventory-item.mapper.ts`
- `inventory-balance.mapper.ts`
- `cycle-count-session.mapper.ts`

---

## 16. Validators

All validators live in:

```text
src/modules/inventory-management/domain/validators/
```

Required validators:
- `inventory-item.validator.ts`
- `inventory-balance.validator.ts`
- `cycle-count-session.validator.ts`

---

## 17. Errors

Context errors live in:

```text
src/modules/inventory-management/inventory-management.errors.ts
```

Required errors:
- `InventoryItemNotFoundError`
- `InventoryLocationNotFoundError`
- `InventoryAllocationFailedError`
- `InvalidInventoryLifecycleTransitionError`
- `CycleCountSessionNotFoundError`
- `CycleCountVarianceApprovalError`

---

## 18. Required Source Tree

```text
src/modules/inventory-management/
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
|-- inventory-management.module.ts
`-- inventory-management.errors.ts
```

---

## 19. File-by-File Responsibilities

- `inventory-item.aggregate.ts`: item master rules and event collection
- `inventory-balance.aggregate.ts`: reservation, release, receipt, and availability rules
- `cycle-count-session.aggregate.ts`: count session lifecycle and variance approval
- `i-inventory-item.repository.ts`: item persistence contract
- `i-inventory-balance.repository.ts`: stock balance persistence contract
- `i-inventory-level-template.repository.ts`: template persistence contract
- `i-inventory-reservation.repository.ts`: reservation persistence contract
- `i-inventory-monitoring.repository.ts`: monitoring read and scan contract
- `i-cycle-count-session.repository.ts`: cycle count persistence contract
- `i-level-read-facade.ts`: academic level read contract
- `i-program-read-facade.ts`: academic program read contract
- `allocate-paid-order.service.ts`: paid order allocation orchestration
- `release-cancelled-order.service.ts`: cancellation release orchestration
- `apply-procurement-receipt.service.ts`: stock-in orchestration
- `run-stock-monitoring.service.ts`: reorder and stale stock checks
- `controllers/admin-auth.controller.ts`: thin admin inventory HTTP adapter
- `inventory-management.module.ts`: Nest wiring only

---

## 20. Related Flows

- `04-inventory-catalog-and-stock-foundation`
- `05-supplier-sourcing-and-purchase-order-receipts`
- `06-paid-order-demand-and-stock-allocation`
- `07-full-shipment-readiness-and-dispatch`
- `08-stock-monitoring-replenishment-and-cycle-counting`

---

## 21. Anti-Patterns Forbidden

- letting `order-management` or `fulfillment` own stock truth
- letting `procurement` write inventory balances directly
- collapsing stock truth back into the retired `src/contexts/*` ownership model
- publishing stock events before persistence succeeds
- treating `orders` as the source of truth for available stock
- adding new inventory ownership to `src/modules/commerce` or `src/modules/operations`
