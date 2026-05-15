# fulfillment Bounded Context

## 1. Purpose

`fulfillment` owns shipment execution after an order is fully ready to ship.

It is the single source of truth for:
- shipment records
- shipment verification state
- dispatch and delivery state
- shipment cancellation state

Target location:

```text
src/modules/fulfillment/
```

---

## 2. Responsibilities

`fulfillment` is responsible for:
- creating one shipment for a ready-to-ship order
- verifying shipment readiness before dispatch
- recording shipment dispatch and delivery
- cancelling shipment execution when allowed
- generating fulfillment-side artifacts such as delivery challans

Only `fulfillment` may:
- mutate shipment records
- decide shipment lifecycle transitions
- publish fulfillment-owned shipment events

---

## 3. Out of Scope

The following are out of scope for `fulfillment`:
- stock balance ownership
- reservation ownership
- supplier ownership
- order payment ownership
- order demand ownership

`fulfillment` starts only after `order-management` has declared the order ready to ship.

---

## 4. Ubiquitous Language

### Shipment
The fulfillment execution record for one fully ready order.

### Ready To Ship
The upstream condition that all order lines are fully allocated.

### Verified Shipment
A shipment that passed the internal admin verification step.

### Dispatched Shipment
A shipment that has physically left the warehouse.

### Delivered Shipment
A shipment whose delivery completion is recorded.

---

## 5. Aggregate Roots and Entities

### Aggregate Root

#### `ShipmentAggregate`
Owns:
- shipment identity
- linked order identity
- shipment status
- delivery challan path
- tracking details
- verification metadata
- dispatch metadata
- pending domain events

No child entities are required for the current flow set.

---

## 6. Value Objects

### `ShipmentStatus`
Encapsulates:
- `pending`
- `verified`
- `shipped`
- `delivered`
- `cancelled`

### `TrackingReference`
Encapsulates carrier and tracking identity when present.

### `DeliveryChallanReference`
Encapsulates generated challan output details.

---

## 7. Domain Events Published

### Required business events
- `fulfillment.shipment-created`

Optional later events:
- `fulfillment.shipment-dispatched`
- `fulfillment.shipment-delivered`

Minimum payload for required events should include:
- `eventId`
- `correlationId`
- `occurredAt`
- `shipmentId`
- `orderId`
- `franchiseId`

---

## 8. Domain Events Subscribed

Required subscribed business events:
- `order-management.order-ready-to-ship`

Subscription rules:
- shipment creation is blocked unless the source event represents a fully ready order
- fulfillment must not infer readiness from raw order tables without the documented upstream contract

---

## 9. State Model

### Primary state owner
- `ShipmentAggregate`

### States
- `pending`
- `verified`
- `shipped`
- `delivered`
- `cancelled`

### Allowed transitions
- `pending -> verified`
- `verified -> shipped`
- `shipped -> delivered`
- `pending -> cancelled`
- `verified -> cancelled`

### Important rules
- one shipment per order is acceptable in the current flow set because partial shipments are out of scope
- shipment creation must fail if the order is not fully ready

---

## 10. Repository Interfaces

All repository interfaces live in:

```text
src/modules/fulfillment/domain/interfaces/
```

### `IShipmentRepository`

```ts
export interface IShipmentRepository {
  findById(id: number): Promise<ShipmentAggregate | null>;
  findByOrderId(orderId: number): Promise<ShipmentAggregate | null>;
  create(shipment: ShipmentAggregate): Promise<ShipmentAggregate>;
  update(shipment: ShipmentAggregate): Promise<ShipmentAggregate>;
}
```

### Read-only query ports

```ts
export interface IOrderShipmentReadFacade {
  getOrderShipmentView(orderId: number): Promise<OrderShipmentView | null>;
}
```

This port is allowed only to load shipment-ready order details needed for challan and shipment creation.

---

## 11. Application Services

All application services live in:

```text
src/modules/fulfillment/application/services/
```

Required service set:
- `create-shipment.service.ts`
- `verify-shipment.service.ts`
- `ship-shipment.service.ts`
- `deliver-shipment.service.ts`
- `cancel-shipment.service.ts`
- `generate-delivery-challan.service.ts`

Required listener set:
- `order-ready-to-ship.listener.ts`

---

## 12. DTOs

All DTOs live in:

```text
src/modules/fulfillment/application/dto/
```

Required DTOs:
- `verify-shipment.dto.ts`
- `ship-shipment.dto.ts`
- `shipment-response.dto.ts`

---

## 13. Controller Contract

Controllers live in:

```text
src/modules/fulfillment/controllers/
```

Auth-split controller files used by the current documented flow set:
- `admin-auth.controller.ts`

Controller rules:
- fulfillment routes stay inside the owning context
- controllers stay thin and delegate to application services
- controllers must not decide stock allocation or order readiness

---

## 14. Persistence Models

All persistence models live in:

```text
src/modules/fulfillment/infrastructure/persistence/
```

Required model:
- `shipment.model.ts`

Target table:
- `shipments`

Durable outbox handling is required for required fulfillment-owned business events.

---

## 15. Mappers

All mappers live in:

```text
src/modules/fulfillment/infrastructure/mappers/
```

Required mapper:
- `shipment.mapper.ts`

---

## 16. Validators

All validators live in:

```text
src/modules/fulfillment/domain/validators/
```

Required validator:
- `shipment.validator.ts`

---

## 17. Errors

Context errors live in:

```text
src/modules/fulfillment/fulfillment.errors.ts
```

Required errors:
- `ShipmentNotFoundError`
- `ShipmentAlreadyExistsForOrderError`
- `ShipmentNotReadyToDispatchError`
- `InvalidShipmentStatusTransitionError`

---

## 18. Required Source Tree

```text
src/modules/fulfillment/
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
|-- fulfillment.module.ts
`-- fulfillment.errors.ts
```

---

## 19. File-by-File Responsibilities

- `shipment.aggregate.ts`: shipment lifecycle and event collection
- `i-shipment.repository.ts`: shipment persistence contract
- `i-order-shipment-read-facade.ts`: order shipment read contract
- `create-shipment.service.ts`: shipment creation orchestration
- `ship-shipment.service.ts`: dispatch orchestration
- `order-ready-to-ship.listener.ts`: event intake from order-management
- `controllers/admin-auth.controller.ts`: thin fulfillment admin HTTP adapter
- `fulfillment.module.ts`: Nest wiring only

---

## 20. Related Flows

- `07-full-shipment-readiness-and-dispatch`

---

## 21. Anti-Patterns Forbidden

- letting fulfillment infer readiness from stock tables
- letting fulfillment create partial shipments for the documented flow set
- letting fulfillment own order or inventory truth
- publishing shipment-created before persistence succeeds
- adding new fulfillment ownership to `src/contexts/*`, `src/modules/commerce`, or `src/modules/operations`
