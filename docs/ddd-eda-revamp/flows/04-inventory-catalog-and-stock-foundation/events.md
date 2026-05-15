# Flow 04 Events: Inventory Catalog and Stock Foundation

## Purpose

This document locks the cross-context contract for Flow 04.

Flow 04 is intentionally light on events. The key contract is a documented read-only relationship from `inventory-management` to `academic-catalog`.

---

## Required Event Inventory

Flow 04 requires:
- no new durable cross-context business event

This is intentional. Inventory item creation and template assignment do not require another context to react in the current flow set.

---

## Cross-Context Contract Used Instead Of A New Event

### Read-only catalog access

Used by:
- `inventory-management`

Owned by:
- `academic-catalog`

Purpose:
- validate level existence
- optionally load program summary data needed for inventory template assignment

Required read-only ports:
- `ILevelReadFacade.getLevelSummary(levelId)`
- `IProgramReadFacade.getProgramSummary(programId)`

---

## Publication Rules

- `inventory-management` does not need to publish a new business event just to persist item master or opening balance state
- if later reporting or projections need inventory lifecycle events, those events must be introduced in a later documented flow

---

## Optional Event Ideas Explicitly Rejected For This Flow

The following are intentionally out of scope:
- `inventory-management.item-created`
- `inventory-management.item-updated`
- `inventory-management.level-template-replaced`

Reason:
- no downstream context currently needs them as business contracts
- adding them now would over-specify the flow before a real subscriber exists

---

## Idempotency Rules

- repeated catalog reads must not create inventory-side shadow records
- repeated initialization of `MAIN_WH` must not emit duplicate side effects

---

## Future Event Expectations

Later flows will introduce required inventory events such as:
- `inventory-management.order-allocated`
- `inventory-management.order-backordered`
- `inventory-management.stock-received`
- `inventory-management.stock-below-reorder-point-detected`

Those are not part of Flow 04 implementation readiness.
