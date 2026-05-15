# Flow 07 Repositories: Full Shipment Readiness and Dispatch

## Purpose

This document defines the minimum repository and read-contract surface needed by Flow 07.

---

## `order-management`

### `IOrderRepository`

Minimum methods:

```ts
export interface IOrderRepository {
  findById(id: number): Promise<OrderAggregate | null>;
  update(order: OrderAggregate): Promise<OrderAggregate>;
}
```

Flow 07 only needs order persistence that supports the ready-to-ship transition.

---

## `fulfillment`

### `IShipmentRepository`

Minimum methods:

```ts
export interface IShipmentRepository {
  findByOrderId(orderId: number): Promise<ShipmentAggregate | null>;
  create(shipment: ShipmentAggregate): Promise<ShipmentAggregate>;
  update(shipment: ShipmentAggregate): Promise<ShipmentAggregate>;
}
```

### Read-only query port

```ts
export interface IOrderShipmentReadFacade {
  getOrderShipmentView(orderId: number): Promise<OrderShipmentView | null>;
}
```

Why this port is justified:
- fulfillment needs shipment-ready order details without owning order tables

---

## Guardrails

- do not let fulfillment write order rows directly
- do not let order-management own shipment tables
- do not let inventory-management create shipments
