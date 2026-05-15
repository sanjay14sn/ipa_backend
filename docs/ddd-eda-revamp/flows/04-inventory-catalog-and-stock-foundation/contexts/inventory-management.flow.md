# Flow 04 Context Delta: inventory-management

## Action

- `Create`

## Role Of The Context In This Flow

`inventory-management` is the primary owner of Flow 04.

It owns:
- inventory item writes
- stock balance foundation
- inventory level template writes

---

## Business Logic Added By This Flow

- create and update inventory items
- assign canonical SKU
- initialize `MAIN_WH` stock balance support
- replace level template sets for one academic level

---

## Events Published And Subscribed In This Flow

### Published
- none required

### Subscribed
- none required

The important cross-context contract in this flow is read-only catalog access.

---

## Repository And Read-Port Impact

Required repository interfaces:
- `IInventoryItemRepository`
- `IInventoryBalanceRepository`
- `IInventoryLevelTemplateRepository`

Required read-only ports:
- `ILevelReadFacade`
- `IProgramReadFacade` when template assignment needs program summary

---

## Application-Service Impact

Required service files:
- `create-inventory-item.service.ts`
- `update-inventory-item.service.ts`
- `manage-level-templates.service.ts`

---

## Persistence Impact

Required persistence files:
- `inventory-item.model.ts`
- `inventory-location.model.ts`
- `inventory-balance.model.ts`
- `inventory-level-template.model.ts`

Required durable outbox coverage:
- inventory outbox infrastructure exists even though no new required cross-context event is emitted in Flow 04

---

## Required Source Tree Or File Impact

Key file additions:
- `domain/interfaces/i-inventory-item.repository.ts`
- `domain/interfaces/i-inventory-balance.repository.ts`
- `domain/interfaces/i-inventory-level-template.repository.ts`
- `application/services/create-inventory-item.service.ts`
- `application/services/manage-level-templates.service.ts`
- `controllers/admin-auth.controller.ts`

---

## Out Of Scope In This Flow

- suppliers
- purchase orders
- reservations
- receipts
- backorders
- shipment readiness

---

## Acceptance Criteria For This Context In Flow 04

`inventory-management` is correctly specified when:
- item and balance ownership are unambiguous
- catalog access is read-only
- the schema and repository contracts are explicit
