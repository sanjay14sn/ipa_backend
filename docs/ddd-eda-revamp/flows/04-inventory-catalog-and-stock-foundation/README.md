# Flow 04: Inventory Catalog and Stock Foundation

## Flow Goal

Establish `inventory-management` as the bounded context that owns item master and stock foundation before procurement, order allocation, or fulfillment logic is added.

This flow creates:
- canonical inventory item identity
- location-aware stock balance structure
- the first inventory-owned write model
- level and program-linked inventory templates through documented read-only catalog access

---

## Why This Flow Comes Next

Later supply and order flows need stable inventory identity and stock structure.

Flow 04 comes before procurement and allocation because it locks:
- item ownership
- SKU policy
- item code and ISO code retention
- main warehouse baseline
- the read-only relationship to `academic-catalog`

---

## Business Outcome

At the end of Flow 04:
- admins can create and maintain inventory items
- each item has a canonical SKU plus item code and ISO code references
- the system has a seeded `MAIN_WH` inventory location
- stock balances exist by item and location
- academic levels can be linked to default inventory templates without giving catalog write ownership to inventory

---

## Trigger

This flow starts when an admin:
- creates a new inventory item
- updates an existing inventory item
- initializes stock at the main warehouse
- assigns or updates level-linked inventory templates

---

## Actors

### Human actors
- platform admin
- operations admin

### System actors
- `inventory-management`
- `academic-catalog` as read-only participant

---

## Participating Contexts

### `inventory-management`
Role in this flow:
- owns inventory item writes
- owns location and balance writes
- owns level template writes

### `academic-catalog`
Role in this flow:
- provides read-only program and level summaries
- remains the sole owner of catalog writes

---

## Flow Scope

This flow includes:
- item master creation and update
- canonical SKU assignment
- location-aware balance foundation
- stock opening balance support
- level and program-linked item template assignment

This flow does not include:
- suppliers
- purchase orders
- receipts
- paid order allocation
- reservations
- backorders
- shipment creation
- cycle counts

---

## Main Aggregates

Primary aggregate roots:
- `InventoryItemAggregate`
- `InventoryBalanceAggregate`

Supporting aggregate:
- `LevelTemplateEntity` under inventory ownership

---

## Mermaid Flowchart

```mermaid
flowchart TD
    Admin[Operations Admin] --> Inventory[inventory-management]
    Inventory --> Item[Inventory Item]
    Inventory --> Location[MAIN_WH]
    Inventory --> Balance[Inventory Balance]
    Inventory --> ReadPort[Read-only Level Lookup]
    ReadPort --> Catalog[academic-catalog]
    Inventory --> Template[Level Inventory Template]
```

---

## Step-by-Step Sequence

1. An admin creates or updates an inventory item in `inventory-management`.
2. `inventory-management` assigns or preserves the canonical SKU and reference codes.
3. `inventory-management` persists the item and ensures a balance row exists for `MAIN_WH`.
4. When level templates are managed, `inventory-management` loads the target level and optional program summary through read-only catalog ports.
5. `inventory-management` replaces the level template set for that level.
6. No other context gains write access to inventory or catalog storage.

---

## Business Rules In This Flow

- canonical SKU is immutable after creation
- item code and ISO code are searchable references, not primary identity
- `MAIN_WH` is seeded and available as the default live location
- inventory templates belong to `inventory-management`, not to `academic-catalog`
- inventory may read level/program facts, but must not write catalog tables

---

## Expected Domain Events

No new durable cross-context business event is required for Flow 04.

The important cross-context contract in this flow is the documented read-only catalog port used by `inventory-management`.

---

## Failure Branches

### Invalid inventory item creation
- item is rejected
- no inventory record is persisted

### Invalid level template assignment
- template replacement fails
- no partial template update is persisted

### Missing catalog reference
- inventory template assignment fails
- inventory does not create catalog shadow data

---

## Idempotency And Consistency Rules

- repeated item updates must not create duplicate SKU identity
- repeated `MAIN_WH` seeding must remain idempotent
- level template replacement should be atomic for a given level
- catalog reads remain synchronous and read-only

---

## Canonical Context Docs Touched

This flow creates or updates:
- `contexts/inventory-management.context.md`
- `contexts/academic-catalog.context.md`

---

## Future Flows Enabled By This One

- `05-supplier-sourcing-and-purchase-order-receipts`
- `06-paid-order-demand-and-stock-allocation`
- `08-stock-monitoring-replenishment-and-cycle-counting`

---

## Acceptance Criteria

Flow 04 is documented correctly when:
- `inventory-management` clearly owns item and stock foundation writes
- `academic-catalog` remains read-only in this flow
- repository and schema contracts are explicit enough to implement
- no supplier, order, or shipment ownership leaks into this flow

---

## Out Of Scope For This Flow

- procurement
- order allocation
- backorders
- shipment readiness
- cycle count execution
