# Flow 06 Repositories: Paid Order Demand and Stock Allocation

## Purpose

This document defines the minimum repository and read-contract surface needed by Flow 06.

---

## `order-management`

### `IOrderRepository`

Minimum methods:

```ts
export interface IOrderRepository {
  findById(id: number): Promise<OrderAggregate | null>;
  create(order: OrderAggregate): Promise<OrderAggregate>;
  update(order: OrderAggregate): Promise<OrderAggregate>;
}
```

### Read-only query port

```ts
export interface IInventoryAvailabilityReadFacade {
  getAvailabilityForItems(
    inventoryItemIds: number[],
  ): Promise<Record<number, InventoryAvailabilityView>>;
}
```

Why this port is justified:
- order checkout may need read-only availability visibility
- reservation itself still remains event-driven and inventory-owned

---

## `inventory-management`

No synchronous write repository is exposed to `order-management`.

Required internal repository contracts inside inventory:
- `IInventoryBalanceRepository`
- `IInventoryReservationRepository`

These stay internal to the owning context.

---

## Guardrails

- do not let `order-management` call a synchronous cross-context reserve method
- do not let inventory write order tables directly
- do not hide the boundary behind a generic shared `commerce` service
