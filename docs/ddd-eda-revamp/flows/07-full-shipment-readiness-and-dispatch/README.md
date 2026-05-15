# Flow 07: Full Shipment Readiness and Dispatch

## Flow Goal

Establish how a fully allocated order becomes ready to ship and how `fulfillment` creates and manages the shipment.

This flow locks the rule:
- no partial shipments

---

## Business Outcome

At the end of Flow 07:
- `order-management` marks a fully allocated order as ready to ship
- `fulfillment` creates one shipment for that order
- admins can verify, dispatch, deliver, or cancel the shipment
- communications may notify users about shipment creation or dispatch

---

## Trigger

This flow starts when:
- `order-management` determines that all lines of an order are fully allocated

---

## Actors

### Human actors
- platform admin
- warehouse admin

### System actors
- `order-management`
- `fulfillment`
- `inventory-management`
- `communications`

---

## Participating Contexts

### `order-management`
Role in this flow:
- decides when the order is fully ready to ship
- publishes the ready-to-ship event

### `fulfillment`
Role in this flow:
- creates the shipment
- manages shipment lifecycle

### `inventory-management`
Role in this flow:
- upstream source of allocation truth
- no shipment ownership

### `communications`
Role in this flow:
- side-effect notifications for shipment milestones

---

## Flow Scope

This flow includes:
- ready-to-ship transition
- shipment creation
- shipment verification
- shipment dispatch and delivery
- shipment cancellation where allowed

This flow does not include:
- order payment
- stock allocation
- procurement receipts
- replenishment logic

---

## Main Aggregates

Primary aggregate roots:
- `OrderAggregate`
- `ShipmentAggregate`

---

## Mermaid Sequence Diagram

```mermaid
sequenceDiagram
    participant Orders as order-management
    participant Fulfillment as fulfillment
    participant Comms as communications

    Orders->>Orders: mark order ready to ship
    Orders-->>Fulfillment: order-management.order-ready-to-ship
    Fulfillment->>Fulfillment: create shipment
    Fulfillment-->>Comms: fulfillment.shipment-created
```

---

## Step-by-Step Sequence

1. `order-management` applies the final allocation state for an order.
2. If every line is fully reserved, `order-management` transitions the order to `ready-to-ship`.
3. `order-management.order-ready-to-ship` is emitted after commit.
4. `fulfillment` creates a shipment for the order.
5. `fulfillment.shipment-created` is emitted after shipment persistence succeeds.
6. Admins verify, dispatch, deliver, or cancel the shipment through fulfillment-owned services.

---

## Business Rules In This Flow

- an order is ready to ship only when all lines are fully allocated
- shipment creation is forbidden for partially allocated orders
- one shipment per order is acceptable in this documented flow set
- fulfillment owns shipment lifecycle, not allocation truth

---

## Expected Domain Events

Required events:
- `order-management.order-ready-to-ship`
- `fulfillment.shipment-created`

Optional later events:
- `fulfillment.shipment-dispatched`
- `fulfillment.shipment-delivered`

---

## Failure Branches

### Not fully allocated
- order does not transition to ready-to-ship
- no shipment is created

### Duplicate ready-to-ship replay
- no duplicate shipment is created

### Shipment dispatch failure
- shipment remains in fulfillment-owned pre-dispatch state
- order readiness truth remains unchanged

---

## Idempotency And Consistency Rules

- order-ready-to-ship is emitted only after readiness persistence succeeds
- shipment-created is emitted only after shipment persistence succeeds
- fulfillment deduplicates shipment creation by order id and `eventId`

---

## Canonical Context Docs Touched

This flow creates or updates:
- `contexts/order-management.context.md`
- `contexts/fulfillment.context.md`
- `contexts/inventory-management.context.md`
- `contexts/communications.context.md`

---

## Acceptance Criteria

Flow 07 is documented correctly when:
- readiness ownership belongs to order-management
- shipment ownership belongs to fulfillment
- no partial shipment rule is explicit
- inventory remains upstream only

---

## Out Of Scope For This Flow

- allocation logic
- replenishment logic
- procurement receipts
