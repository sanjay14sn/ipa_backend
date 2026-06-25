import { Injectable } from "@nestjs/common";
import { FranchiseRepository } from "@franchise-network/infrastructure/repositories/franchise.repository";
import { InventoryItemRepository } from "@inventory-management/infrastructure/repositories/inventory-item.repository";
import { OrderRepository } from "@order-management/infrastructure/repositories/order.repository";
import { OrderLineRepository } from "@order-management/infrastructure/repositories/order-line.repository";
import { OrderQueryService } from "@order-management/application/services/order-query.service";
import { FranchiseNetworkReadFacade } from "@franchise-network/application/services/franchise-network-read.facade";
import type { AdminJwtPayload } from "@infra/auth/auth.types";
import { ShipmentRepository } from "../../infrastructure/repositories/shipment.repository";

@Injectable()
export class ListShipmentsService {
  constructor(
    private readonly shipments: ShipmentRepository,
    private readonly orders: OrderRepository,
    private readonly orderLines: OrderLineRepository,
    private readonly franchises: FranchiseRepository,
    private readonly inventoryItems: InventoryItemRepository,
    private readonly orderQueries: OrderQueryService,
    private readonly franchiseReads: FranchiseNetworkReadFacade,
  ) {}

  async execute(
    params: {
      page?: number;
      limit?: number;
      search?: string;
      status?: string;
      franchiseId?: string;
      regionAdminId?: number;
    } = {},
    admin?: AdminJwtPayload,
  ) {
    let shipmentRows = await this.shipments.findFiltered({
      franchiseId: params.franchiseId,
      status: params.status,
    });

    // Scope to the franchises this admin can see (regional admin → their region;
    // super admin → all). Mirrors order/payment scoping so shipments are never
    // leaked across regions.
    const visibleFranchiseIds =
      await this.franchiseReads.listOperationalFranchiseIdsForAdmin(
        admin,
        params.regionAdminId,
      );
    if (visibleFranchiseIds !== null) {
      const allowed = new Set(visibleFranchiseIds);
      shipmentRows = shipmentRows.filter((s: any) =>
        allowed.has(s.franchiseId),
      );
    }

    if (!shipmentRows.length) {
      return this.paginate([], params.page, params.limit ?? 20);
    }

    const orderIds = shipmentRows.map((s: any) => s.orderId);
    const franchiseIds = [
      ...new Set(shipmentRows.map((s: any) => s.franchiseId)),
    ];

    const [orders, lines, franchiseSummaries, dispatchByOrderId] =
      await Promise.all([
        this.orders.findByIds(orderIds),
        this.orderLines.findByOrderIds(orderIds),
        this.franchises.findByIds(franchiseIds),
        this.orderQueries.getEnrichedDispatchItemsByOrderIds(orderIds),
      ]);

    const inventoryItemIds = [
      ...new Set(lines.map((l: any) => l.inventoryItemId)),
    ];
    const inventoryItems =
      await this.inventoryItems.findByIds(inventoryItemIds);

    const orderById = new Map(orders.map((o) => [o.id, o]));
    const linesByOrderId = new Map<number, any[]>();
    for (const line of lines) {
      const bucket = linesByOrderId.get(line.orderId) ?? [];
      bucket.push(line);
      linesByOrderId.set(line.orderId, bucket);
    }
    const franchiseById = new Map(franchiseSummaries.map((f) => [f.id, f]));
    const inventoryById = new Map(inventoryItems.map((i) => [i.id, i]));

    let mapped = shipmentRows.map((shipment: any) => {
      const order = orderById.get(shipment.orderId) as any;
      const franchise = franchiseById.get(shipment.franchiseId) as any;
      const orderLines = linesByOrderId.get(shipment.orderId) ?? [];
      const dispatchList = dispatchByOrderId.get(shipment.orderId) ?? [];
      const lineQtySum = orderLines.reduce(
        (sum: number, l: any) => sum + l.quantity,
        0,
      );

      return {
        id: shipment.id,
        orderId: shipment.orderId,
        referenceId: order?.referenceId ?? `Order #${shipment.orderId}`,
        franchiseId: shipment.franchiseId,
        franchise: franchise
          ? { id: franchise.id, name: franchise.name, city: franchise.city }
          : null,
        totalAmount: Number(order?.totalAmount ?? 0),
        status: shipment.status,
        trackingNumber: shipment.trackingNumber ?? null,
        carrier: shipment.carrier ?? null,
        dcPdfPath: shipment.dcPdfPath ?? null,
        readyToShipAt: order?.readyToShipAt ?? null,
        totalItems: lineQtySum + dispatchList.length,
        orderItems: orderLines.map((line: any) => {
          const inv = inventoryById.get(line.inventoryItemId) as any;
          return {
            id: line.id,
            inventoryItemId: line.inventoryItemId,
            quantity: line.quantity,
            reservedQty: line.reservedQty ?? 0,
            fulfilledQty: line.fulfilledQty ?? 0,
            inventory: inv
              ? { id: inv.id, name: inv.name, sku: inv.sku }
              : null,
          };
        }),
        dispatchItems: dispatchList,
        createdAt: shipment.createdAt,
        updatedAt: shipment.updatedAt,
      };
    });

    if (params.search?.trim()) {
      const needle = params.search.trim().toLowerCase();
      mapped = mapped.filter((row) =>
        [row.referenceId, row.franchise?.name, row.status, row.trackingNumber]
          .filter(Boolean)
          .some((val) => String(val).toLowerCase().includes(needle)),
      );
    }

    return this.paginate(mapped, params.page, params.limit ?? 20);
  }

  private paginate<T>(rows: T[], page = 1, limit = 20) {
    const safePage = Math.max(1, Number(page ?? 1));
    const safeLimit = Math.max(1, Number(limit ?? 20));
    const start = (safePage - 1) * safeLimit;
    return {
      rows: rows.slice(start, start + safeLimit),
      total: rows.length,
      page: safePage,
      limit: safeLimit,
      totalPages: Math.max(1, Math.ceil(rows.length / safeLimit)),
    };
  }
}
