# Flow 06: Paid Order Demand and Stock Allocation

## Flow Goal

Establish how `order-management` publishes paid demand and how `inventory-management` decides whether that demand is allocated or backordered.

This flow keeps ownership clean:
- orders own order lifecycle and demand state
- inventory owns reservation and stock truth

---

## Business Outcome

At the end of Flow 06:
- a paid order publishes inventory demand
- inventory attempts reservation
- the order becomes either allocated or backordered
- cancelled orders trigger stock release
- communications may notify on backorder outcomes

---

## Trigger

This flow starts when:
- a franchise order becomes paid
- an admin cancels an active order whose demand had been sent to inventory

---

## Actors

### Human actors
- franchisee
- platform admin

### System actors
- `order-management`
- `inventory-management`
- `communications`

---

## Participating Contexts

### `order-management`
Role in this flow:
- owns the order and order lines
- publishes paid and cancelled demand facts
- applies allocation and backorder outcomes

### `inventory-management`
Role in this flow:
- reads and validates stock availability
- reserves stock where possible
- decides allocated or backordered outcomes
- releases stock after cancellation

### `communications`
Role in this flow:
- notifies relevant users when an order is backordered or cancelled

---

## Flow Scope

This flow includes:
- paid order demand publication
- optional checkout-time availability reads
- reservation attempt
- allocated outcome
- backordered outcome
- cancellation release

This flow does not include:
- supplier receipts
- shipment creation
- dispatch and delivery
- replenishment draft generation

---

## Main Aggregates

Primary aggregate roots:
- `OrderAggregate`
- `InventoryBalanceAggregate`

Supporting entity:
- `InventoryReservationEntity`

---

## Mermaid Sequence Diagram

```mermaid
sequenceDiagram
    participant Orders as order-management
    participant Inventory as inventory-management
    participant Comms as communications

    Orders->>Orders: persist paid order
    Orders-->>Inventory: order-management.order-paid
    Inventory->>Inventory: reserve or backorder
    Inventory-->>Orders: inventory-management.order-allocated or order-backordered
    Inventory-->>Comms: inventory-management.order-backordered
```

---

## Step-by-Step Sequence

1. `order-management` persists the order in paid state.
2. `order-management.order-paid` is emitted after commit.
3. `inventory-management` attempts reservation for every demanded line.
4. If all lines can be reserved, `inventory-management.order-allocated` is emitted.
5. If one or more lines cannot be fully reserved, `inventory-management.order-backordered` is emitted with the unresolved quantities.
6. `order-management` applies the inventory outcome to order state.
7. If the order is cancelled, `order-management.order-cancelled` is emitted after cancellation persistence.
8. `inventory-management` releases any active reservation and emits `inventory-management.stock-released`.

---

## Business Rules In This Flow

- paid demand is the trigger for allocation
- stock mutation remains inventory-owned
- backorder is a valid outcome
- cancellation release is explicit and event-driven
- availability reads may be synchronous, but reservation is not

---

## Expected Domain Events

Required events:
- `order-management.order-paid`
- `order-management.order-cancelled`
- `inventory-management.order-allocated`
- `inventory-management.order-backordered`
- `inventory-management.stock-released`

---

## Failure Branches

### Paid order replay
- the order-paid event is deduplicated
- inventory does not reserve twice

### Allocation failure
- order remains in pending-allocation or backordered state
- no ready-to-ship event is emitted here

### Cancellation replay
- stock release is idempotent
- released quantities are not applied twice

---

## Idempotency And Consistency Rules

- paid and cancelled events are post-commit only
- inventory allocation handlers deduplicate by `eventId`
- order-management applies inventory outcomes idempotently
- this flow stops at allocation and release; full shipment readiness is deferred to Flow 07

---

## Canonical Context Docs Touched

This flow creates or updates:
- `contexts/order-management.context.md`
- `contexts/inventory-management.context.md`
- `contexts/communications.context.md`

---

## Future Flows Enabled By This One

- `07-full-shipment-readiness-and-dispatch`
- `08-stock-monitoring-replenishment-and-cycle-counting`

---

## Acceptance Criteria

Flow 06 is documented correctly when:
- order demand ownership and stock truth ownership are clearly split
- reservation and backorder outcomes are explicit
- cancellation release is explicit
- shipment creation is not pulled into this flow

---

## Out Of Scope For This Flow

- shipment creation
- dispatch and delivery
- replenishment draft creation
