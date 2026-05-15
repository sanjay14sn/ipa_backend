# Flow 04 Checklist: Inventory Catalog and Stock Foundation

## Purpose

This checklist is the readiness gate for Flow 04.

Flow 04 is complete at the planning level only when:
- the full flow package exists
- participating canonical context specs are aligned
- ownership of inventory item and stock foundation writes is unambiguous

---

## Flow Summary

### Flow name
- `04-inventory-catalog-and-stock-foundation`

### Participating contexts
- `inventory-management`
- `academic-catalog`

### Main business outcome
- inventory item master exists under one owner
- stock balance structure exists
- level templates can be assigned through documented read-only catalog access

---

## Required Documents For This Flow

### Flow package files
- `README.md`
- `events.md`
- `repositories.md`
- `schema.md`
- `checklist.md`
- `contexts/inventory-management.flow.md`
- `contexts/academic-catalog.flow.md`

### Canonical context files
- `contexts/inventory-management.context.md`
- `contexts/academic-catalog.context.md`

---

## Architectural Decisions That Must Be Locked

- `inventory-management` is the sole owner of inventory item and balance writes
- `academic-catalog` remains read-only in this flow
- canonical SKU is the primary inventory identity
- `MAIN_WH` is the seeded live location
- no new cross-context business event is required for this flow

---

## Business Logic Checklist

- [ ] item creation is explicit
- [ ] canonical SKU assignment is explicit
- [ ] item code and ISO code references are not treated as primary identity
- [ ] balance initialization is explicit
- [ ] level template replacement is explicit
- [ ] catalog reads are read-only and documented

---

## Repository And Read-Contract Checklist

- [ ] `IInventoryItemRepository` is explicit
- [ ] `IInventoryBalanceRepository` is explicit
- [ ] `IInventoryLevelTemplateRepository` is explicit
- [ ] `ILevelReadFacade` is explicit
- [ ] `IProgramReadFacade` is explicit if used

---

## Schema Checklist

- [ ] `inventory_items`
- [ ] `inventory_locations`
- [ ] `inventory_balances`
- [ ] `inventory_level_templates`
- [ ] `outbox_events`
- [ ] `MAIN_WH` seed rule is explicit

---

## Event Contract Checklist

- [ ] `events.md` explicitly states that no new durable cross-context business event is required
- [ ] read-only catalog access is documented as the cross-context contract used instead

---

## Tests Required Before Flow 04 Can Be Considered Complete

- [ ] item master creation supports canonical SKU identity
- [ ] `MAIN_WH` seeding is idempotent
- [ ] level template replacement is atomic
- [ ] catalog read failures do not create shadow data

---

## Review Gate

Flow 04 may proceed only when:
- [ ] the full package exists
- [ ] canonical context docs are aligned
- [ ] repository contracts match across docs
- [ ] schema ownership matches across docs
- [ ] no new business ownership is assigned to `src/contexts`, `src/modules/commerce`, or `src/modules/operations`
