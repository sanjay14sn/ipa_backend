# Flow 08: Stock Monitoring, Replenishment, and Cycle Counting

## Flow Goal

Establish how `inventory-management` monitors stock health and how `procurement` creates replenishment drafts from those signals.

This flow also formalizes cycle counting as an inventory-owned control process.

---

## Business Outcome

At the end of Flow 08:
- low stock can be detected from inventory-owned rules
- stale or risky stock can be surfaced
- cycle counts and approved variances are explicit
- procurement can create draft purchase orders from inventory signals
- communications can alert the right admins without owning the workflow

---

## Trigger

This flow starts when:
- stock falls below reorder point
- a scheduled monitoring job detects stale or risky stock
- an admin starts or approves a cycle count

---

## Actors

### Human actors
- operations admin
- warehouse admin
- procurement admin

### System actors
- `inventory-management`
- `procurement`
- `communications`

---

## Participating Contexts

### `inventory-management`
Role in this flow:
- owns stock health detection
- owns cycle counts
- publishes monitoring events

### `procurement`
Role in this flow:
- consumes low-stock signals
- creates replenishment drafts for admin review

### `communications`
Role in this flow:
- alerts admins about low stock, variance, and replenishment drafts

---

## Flow Scope

This flow includes:
- low-stock detection
- reorder point logic
- replenishment input preparation
- draft purchase order creation
- cycle count sessions and variance approval
- stock health alerts

This flow does not include:
- auto-confirming purchase orders
- paid order allocation
- shipment creation

---

## Main Aggregates

Primary aggregate roots:
- `InventoryBalanceAggregate`
- `CycleCountSessionAggregate`
- `PurchaseOrderAggregate`

---

## Mermaid Sequence Diagram

```mermaid
sequenceDiagram
    participant Inventory as inventory-management
    participant Procurement as procurement
    participant Comms as communications

    Inventory->>Inventory: detect low stock or variance
    Inventory-->>Procurement: inventory-management.stock-below-reorder-point-detected
    Procurement->>Procurement: create draft PO
    Procurement-->>Comms: procurement.replenishment-draft-created
```

---

## Step-by-Step Sequence

1. `inventory-management` evaluates balances against reorder policy.
2. If an item falls below reorder point, `inventory-management.stock-below-reorder-point-detected` is emitted.
3. `procurement` loads replenishment inputs and creates a draft purchase order for admin review.
4. `procurement.replenishment-draft-created` is emitted after draft persistence succeeds.
5. If a cycle count finds variance, `inventory-management` records the approved adjustment and emits `inventory-management.cycle-count-variance-detected`.
6. `communications` may alert admins about low stock, variance, or draft replenishment.

---

## Business Rules In This Flow

- monitoring rules are inventory-owned
- replenishment drafts are procurement-owned
- replenishment stops at draft state; no auto-confirmation
- cycle count variance is not applied silently
- communications remains side-effect only

---

## Expected Domain Events

Required events:
- `inventory-management.stock-below-reorder-point-detected`
- `inventory-management.cycle-count-variance-detected`
- `procurement.replenishment-draft-created`

---

## Failure Branches

### Duplicate low-stock detection
- handlers deduplicate by `eventId`
- replenishment drafts are not created repeatedly for the same unchanged stock condition

### Cycle count approval failure
- variance remains unresolved
- no adjustment event is emitted

### Draft replenishment creation failure
- inventory monitoring truth remains committed
- procurement retry or admin recovery is required

---

## Idempotency And Consistency Rules

- monitoring events are published only after inventory detection or approval state is persisted
- procurement draft creation must be idempotent for the same signal window
- communications side effects must not change inventory or procurement truth

---

## Canonical Context Docs Touched

This flow creates or updates:
- `contexts/inventory-management.context.md`
- `contexts/procurement.context.md`
- `contexts/communications.context.md`

---

## Acceptance Criteria

Flow 08 is documented correctly when:
- stock health ownership belongs to inventory
- replenishment draft ownership belongs to procurement
- cycle count ownership is explicit
- auto-confirmation is explicitly excluded

---

## Out Of Scope For This Flow

- supplier receipt posting
- paid order allocation
- shipment readiness
