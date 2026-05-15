# order-management Bounded Context

## 1. Purpose

`order-management` owns franchise order demand, order lifecycle, and shipment-readiness state.

It is the single source of truth for:
- order headers and lines
- paid order demand
- order cancellation state
- allocation-facing order state
- ready-to-ship state for full shipments

Target location:

```text
src/modules/order-management/
```

---

## 2. Responsibilities

`order-management` is responsible for:
- creating orders
- persisting order lines and demand quantities
- marking orders paid
- publishing order demand events after paid state is committed
- applying allocation and backorder outcomes received from inventory
- deciding when an order is ready to ship
- applying cancellation state and publishing release demand

Only `order-management` may:
- mutate order lifecycle state
- mutate order line reservation-facing fields
- publish order-owned demand and readiness events

---

## 3. Out of Scope

The following are out of scope for `order-management`:
- stock balance ownership
- supplier ownership
- purchase receipt ownership
- shipment execution ownership
- outbound communications ownership

`order-management` owns demand and order state, not stock truth or shipment truth.

---

## 4. Ubiquitous Language

### Paid Order
An order whose payment condition is complete and whose demand may now be sent to inventory.

### Allocation Attempt
The stock reservation request triggered by a paid order.

### Allocated Order
An order whose lines are fully reserved.

### Backordered Order
An order whose paid demand could not be fully reserved yet.

### Ready To Ship Order
An order whose lines are fully allocated and eligible for shipment creation.

### Cancelled Order
An order whose active demand is withdrawn and whose stock reservation must be released.

---

## 5. Aggregate Roots and Entities

### Aggregate Root

#### `OrderAggregate`
Owns:
- order identity
- order lines
- payment state
- lifecycle state
- allocation state
- fulfillment readiness state
- pending domain events

### Child Entities

#### `OrderLineEntity`
Represents one line of demand with ordered, reserved, backordered, and fulfilled quantities.

---

## 6. Value Objects

### `OrderLifecycleStatus`
Encapsulates:
- `active`
- `cancelled`

### `OrderAllocationStatus`
Encapsulates:
- `pending-allocation`
- `allocated`
- `backordered`
- `released`

### `OrderFulfillmentStatus`
Encapsulates:
- `pending-allocation`
- `backordered`
- `ready-to-ship`
- `shipped`
- `delivered`
- `cancelled`

---

## 7. Domain Events Published

### Required business events
- `order-management.order-paid`
- `order-management.order-cancelled`
- `order-management.order-ready-to-ship`

Minimum payload fields should include:
- `eventId`
- `correlationId`
- `occurredAt`
- `orderId`
- `franchiseId`
- order line quantities relevant to downstream handlers

---

## 8. Domain Events Subscribed

Required subscribed business events:
- `inventory-management.order-allocated`
- `inventory-management.order-backordered`
- `inventory-management.stock-released`

Subscription rules:
- inventory outcomes are applied only through order-management listeners or services
- inventory and fulfillment do not write order tables directly

---

## 9. State Model

### Primary state owner
- `OrderAggregate`

### Lifecycle state
- `active`
- `cancelled`

### Allocation state
- `pending-allocation`
- `allocated`
- `backordered`
- `released`

### Fulfillment state
- `pending-allocation`
- `backordered`
- `ready-to-ship`
- `shipped`
- `delivered`
- `cancelled`

### Important rules
- paid demand is published only after the paid state is persisted
- an order becomes `ready-to-ship` only when all lines are fully reserved
- full shipments only means no order may be split across multiple shipment creation events

---

## 10. Repository Interfaces

All repository interfaces live in:

```text
src/modules/order-management/domain/interfaces/
```

### `IOrderRepository`

```ts
export interface IOrderRepository {
  findById(id: number): Promise<OrderAggregate | null>;
  create(order: OrderAggregate): Promise<OrderAggregate>;
  update(order: OrderAggregate): Promise<OrderAggregate>;
}
```

### Read-only query ports

```ts
export interface IInventoryAvailabilityReadFacade {
  getAvailabilityForItems(
    inventoryItemIds: number[],
  ): Promise<Record<number, InventoryAvailabilityView>>;
}
```

This port is allowed only for checkout-time visibility. Actual stock mutation remains event-driven.

---

## 11. Application Services

All application services live in:

```text
src/modules/order-management/application/services/
```

Required service set:
- `create-order.service.ts`
- `mark-order-paid.service.ts`
- `cancel-order.service.ts`
- `apply-order-allocation.service.ts`
- `apply-order-backorder.service.ts`
- `apply-stock-release.service.ts`

Required listener set:
- `order-allocated.listener.ts`
- `order-backordered.listener.ts`
- `stock-released.listener.ts`

---

## 12. DTOs

All DTOs live in:

```text
src/modules/order-management/application/dto/
```

Required DTOs:
- `create-order.dto.ts`
- `mark-order-paid.dto.ts`
- `cancel-order.dto.ts`
- `order-response.dto.ts`
- `order-line-response.dto.ts`

---

## 13. Controller Contract

Controllers live in:

```text
src/modules/order-management/controllers/
```

Auth-split controller files used by the current documented flow set:
- `franchisee-auth.controller.ts`
- `admin-auth.controller.ts`

Controller rules:
- order routes stay inside the owning context
- controllers stay thin and delegate to application services
- controllers must not reserve or release stock directly

---

## 14. Persistence Models

All persistence models live in:

```text
src/modules/order-management/infrastructure/persistence/
```

Required models:
- `order.model.ts`
- `order-line.model.ts`

Target tables:
- `orders`
- `order_items`

Expected schema additions include:
- `paid_at`
- `allocation_status`
- `fulfillment_status`
- `ready_to_ship_at`
- `backordered_at`
- `reserved_qty`
- `backordered_qty`
- `fulfilled_qty`

Durable outbox handling is required for order-owned business events.

---

## 15. Mappers

All mappers live in:

```text
src/modules/order-management/infrastructure/mappers/
```

Required mapper:
- `order.mapper.ts`

---

## 16. Validators

All validators live in:

```text
src/modules/order-management/domain/validators/
```

Required validator:
- `order.validator.ts`

---

## 17. Errors

Context errors live in:

```text
src/modules/order-management/order-management.errors.ts
```

Required errors:
- `OrderNotFoundError`
- `OrderAlreadyPaidError`
- `OrderAlreadyCancelledError`
- `InvalidOrderReadyToShipTransitionError`

---

## 18. Required Source Tree

```text
src/modules/order-management/
|-- application/
|   |-- dto/
|   |-- services/
|   `-- listeners/
|-- controllers/
|   |-- franchisee-auth.controller.ts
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
|-- order-management.module.ts
`-- order-management.errors.ts
```

---

## 19. File-by-File Responsibilities

- `order.aggregate.ts`: order lifecycle, allocation state, and event collection
- `order-line.entity.ts`: line-level quantity state
- `i-order.repository.ts`: order persistence contract
- `i-inventory-availability-read-facade.ts`: inventory availability read contract
- `mark-order-paid.service.ts`: paid order orchestration and outbox handoff
- `apply-order-allocation.service.ts`: inventory allocation outcome application
- `apply-order-backorder.service.ts`: backorder outcome application
- `controllers/franchisee-auth.controller.ts`: franchise order HTTP adapter
- `controllers/admin-auth.controller.ts`: admin order read and cancel adapter
- `order-management.module.ts`: Nest wiring only

---

## 20. Related Flows

- `06-paid-order-demand-and-stock-allocation`
- `07-full-shipment-readiness-and-dispatch`

---

## 21. Anti-Patterns Forbidden

- letting order-management own stock balances
- letting inventory-management or fulfillment write orders directly
- marking an order ready to ship before all lines are reserved
- treating partial shipment as an acceptable default in this flow set
- adding new order ownership to `src/contexts/*`, `src/modules/commerce`, or `src/modules/operations`
