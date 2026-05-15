# Flow 05: Supplier Sourcing and Purchase Order Receipts

## Flow Goal

Establish `procurement` as the bounded context that owns suppliers, sourcing terms, purchase orders, and purchase receipts.

This flow creates the first supply-side handoff into `inventory-management` without shared table writes.

---

## Business Outcome

At the end of Flow 05:
- admins can maintain suppliers
- admins can maintain supplier-item sourcing terms
- purchase orders can be created and confirmed
- receipts can be posted against confirmed purchase orders
- inventory stock-in happens through a durable procurement event after receipt persistence succeeds

---

## Trigger

This flow starts when an admin:
- creates or updates a supplier
- defines sourcing terms for an inventory item
- creates or confirms a purchase order
- posts a purchase receipt

---

## Actors

### Human actors
- platform admin
- procurement admin
- warehouse admin

### System actors
- `procurement`
- `inventory-management`
- `communications`

---

## Participating Contexts

### `procurement`
Role in this flow:
- owns supplier and purchase order writes
- owns receipt persistence
- publishes receipt-posted events

### `inventory-management`
Role in this flow:
- consumes posted receipt events
- applies stock increase and cost updates

### `communications`
Role in this flow:
- may notify on receipt variance or important inbound supply outcomes

---

## Flow Scope

This flow includes:
- supplier master maintenance
- supplier-item sourcing terms
- purchase order creation and confirmation
- receipt posting
- receipt variance capture
- stock-in handoff to inventory

This flow does not include:
- order demand
- reservations
- backorders
- shipment creation
- replenishment draft generation
- cycle counts

---

## Main Aggregates

Primary aggregate roots:
- `SupplierAggregate`
- `PurchaseOrderAggregate`

---

## Mermaid Sequence Diagram

```mermaid
sequenceDiagram
    actor Admin
    participant Procurement as procurement
    participant Outbox as Outbox
    participant Inventory as inventory-management
    participant Comms as communications

    Admin->>Procurement: Post purchase receipt
    Procurement->>Procurement: Persist receipt and variance
    Procurement->>Outbox: enqueue procurement.purchase-receipt-posted
    Outbox-->>Inventory: procurement.purchase-receipt-posted
    Inventory->>Inventory: apply stock and weighted average cost
    Outbox-->>Comms: procurement.purchase-receipt-posted
```

---

## Step-by-Step Sequence

1. An admin creates or updates a supplier.
2. An admin links inventory items to supplier sourcing terms.
3. An admin creates and confirms a purchase order.
4. A warehouse or admin actor posts a purchase receipt against the confirmed order.
5. `procurement` persists the receipt and any variance details.
6. `procurement.purchase-receipt-posted` is emitted after commit.
7. `inventory-management` applies stock increase and cost recalculation.
8. `communications` may notify relevant admins if variance requires attention.

---

## Business Rules In This Flow

- only confirmed purchase orders can accept receipts
- procurement owns receipt truth
- inventory owns stock truth
- procurement never writes inventory balance tables directly
- receipt variance is recorded at receipt time, not reconstructed later

---

## Expected Domain Events

Required events:
- `procurement.purchase-receipt-posted`

Optional later event:
- `procurement.purchase-receipt-variance-detected`

---

## Failure Branches

### Receipt against invalid order state
- receipt is rejected
- no procurement event is emitted

### Inventory stock-in handler failure
- procurement receipt remains committed
- inventory retry or recovery is required through durable event handling

### Duplicate receipt replay
- handlers deduplicate by `eventId`
- stock is not applied twice

---

## Idempotency And Consistency Rules

- receipt-posted events are emitted only after procurement persistence succeeds
- inventory receipt handling must be idempotent
- communications side effects must not roll back committed procurement truth

---

## Canonical Context Docs Touched

This flow creates or updates:
- `contexts/procurement.context.md`
- `contexts/inventory-management.context.md`
- `contexts/communications.context.md`

---

## Future Flows Enabled By This One

- `06-paid-order-demand-and-stock-allocation`
- `08-stock-monitoring-replenishment-and-cycle-counting`

---

## Acceptance Criteria

Flow 05 is documented correctly when:
- supplier and purchase order ownership are unambiguous
- stock-in is event-driven
- receipt variance handling is explicit
- communications remains side-effect only

---

## Out Of Scope For This Flow

- paid order allocation
- backorder handling
- full shipment readiness
- replenishment draft creation
