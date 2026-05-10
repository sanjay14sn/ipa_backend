import { Injectable } from '@nestjs/common';
import { Op } from '@sequelize/core';
import { Franchise } from '@franchise-network/infrastructure/persistence/franchise.model';
import { InventoryItem } from '@inventory-management/infrastructure/persistence/inventory-item.model';
import { OrderRecord } from '@order-management/infrastructure/persistence/order.model';
import { OrderLineRecord } from '@order-management/infrastructure/persistence/order-line.model';
import { ShipmentRecord } from '../../infrastructure/persistence/shipment.model';

@Injectable()
export class ListShipmentsService {
  async execute(params: {
    page?: number;
    limit?: number;
    search?: string;
    status?: string;
    franchiseId?: string;
  } = {}) {
    const where: Record<string, unknown> = {};
    if (params.franchiseId) where.franchiseId = params.franchiseId;
    if (params.status && params.status !== 'all') where.status = params.status;

    let shipments = (await ShipmentRecord.findAll({
      where,
      order: [['createdAt', 'DESC']],
    } as any)) as any[];

    if (!shipments.length) {
      return this.paginate([], params.page, params.limit ?? 20);
    }

    const orderIds = shipments.map((s) => s.orderId);
    const franchiseIds = [...new Set(shipments.map((s) => s.franchiseId))];

    const [orders, lines, franchises] = await Promise.all([
      OrderRecord.findAll({
        where: { id: { [Op.in]: orderIds } } as any,
      } as any) as Promise<any[]>,
      OrderLineRecord.findAll({
        where: { orderId: { [Op.in]: orderIds } } as any,
        order: [['orderId', 'ASC'], ['id', 'ASC']],
      } as any) as Promise<any[]>,
      Franchise.findAll({
        where: { id: { [Op.in]: franchiseIds } } as any,
      } as any) as Promise<any[]>,
    ]);

    const inventoryItemIds = [...new Set(lines.map((l: any) => l.inventoryItemId))];
    const inventoryItems = inventoryItemIds.length
      ? ((await InventoryItem.findAll({
          where: { id: { [Op.in]: inventoryItemIds } } as any,
        } as any)) as any[])
      : [];

    const orderById = new Map(orders.map((o) => [o.id, o]));
    const linesByOrderId = new Map<number, any[]>();
    for (const line of lines) {
      const bucket = linesByOrderId.get(line.orderId) ?? [];
      bucket.push(line);
      linesByOrderId.set(line.orderId, bucket);
    }
    const franchiseById = new Map(franchises.map((f) => [f.id, f]));
    const inventoryById = new Map(inventoryItems.map((i) => [i.id, i]));

    let mapped = shipments.map((shipment) => {
      const order = orderById.get(shipment.orderId);
      const franchise = franchiseById.get(shipment.franchiseId);
      const orderLines = linesByOrderId.get(shipment.orderId) ?? [];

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
        totalItems: orderLines.reduce((sum: number, l: any) => sum + l.quantity, 0),
        orderItems: orderLines.map((line: any) => {
          const inv = inventoryById.get(line.inventoryItemId);
          return {
            id: line.id,
            inventoryItemId: line.inventoryItemId,
            quantity: line.quantity,
            reservedQty: line.reservedQty ?? 0,
            fulfilledQty: line.fulfilledQty ?? 0,
            inventory: inv ? { id: inv.id, name: inv.name, sku: inv.sku } : null,
          };
        }),
        createdAt: (shipment as any).createdAt,
        updatedAt: (shipment as any).updatedAt,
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
