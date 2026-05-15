# Flow 04 Repositories: Inventory Catalog and Stock Foundation

## Purpose

This document defines the minimum repository and read-contract surface needed by Flow 04.

It stays intentionally lean:
- enough to own inventory item writes
- enough to own stock balance foundation
- enough to assign level templates
- enough to read catalog facts without cross-context writes

---

## `inventory-management`

### `IInventoryItemRepository`

Minimum methods:

```ts
export interface IInventoryItemRepository {
  findById(id: number): Promise<InventoryItemAggregate | null>;
  findBySku(sku: string): Promise<InventoryItemAggregate | null>;
  create(item: InventoryItemAggregate): Promise<InventoryItemAggregate>;
  update(item: InventoryItemAggregate): Promise<InventoryItemAggregate>;
}
```

### `IInventoryBalanceRepository`

Minimum methods:

```ts
export interface IInventoryBalanceRepository {
  findByItemAndLocation(
    inventoryItemId: number,
    locationId: number,
  ): Promise<InventoryBalanceAggregate | null>;
  createOpeningBalance(
    balance: InventoryBalanceAggregate,
  ): Promise<InventoryBalanceAggregate>;
  update(balance: InventoryBalanceAggregate): Promise<InventoryBalanceAggregate>;
}
```

### `IInventoryLevelTemplateRepository`

Minimum methods:

```ts
export interface IInventoryLevelTemplateRepository {
  replaceForLevel(
    levelId: number,
    templates: LevelTemplateEntity[],
  ): Promise<void>;
  findByLevelId(levelId: number): Promise<LevelTemplateEntity[]>;
}
```

---

## Read Contracts Needed From `academic-catalog`

### `ILevelReadFacade`

```ts
export interface ILevelReadFacade {
  getLevelSummary(levelId: number): Promise<LevelSummaryView | null>;
}
```

### `IProgramReadFacade`

```ts
export interface IProgramReadFacade {
  getProgramSummary(programId: number): Promise<ProgramSummaryView | null>;
}
```

Why these ports are justified:
- the interaction is read-only
- the lookup is cheaper and clearer than forcing a new projection
- the flow does not give inventory write access to catalog storage

---

## Guardrails

- do not force generic CRUD onto inventory repositories
- do not expose catalog write repositories across the boundary
- do not create a shared `commerce` facade for this flow
- do not let `inventory-management` import catalog ORM models
