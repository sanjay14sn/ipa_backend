import { Inject, Injectable } from "@nestjs/common";
import { PurchaseOrderStatus } from "@shared/enums/domain.enums";
import type { AdminJwtPayload } from "@infra/auth/auth.types";
import { ProcurementListQueryDto } from "../dto/procurement-list-query.dto";
import {
  IInventoryItemReadFacade,
  INVENTORY_ITEM_READ_FACADE,
} from "../../domain/interfaces/i-inventory-item-read-facade";
import { ProcurementReadRepository } from "../../infrastructure/repositories/procurement-read.repository";

@Injectable()
export class ProcurementQueryService {
  constructor(
    private readonly reads: ProcurementReadRepository,
    @Inject(INVENTORY_ITEM_READ_FACADE)
    private readonly inventoryItems: IInventoryItemReadFacade,
  ) {}

  /**
   * Every admin's procurement is scoped to their own warehouse; the super
   * admin's warehouse is central (location 1). Cross-region procurement is
   * visible only on the read-only Regions tracking page. `undefined` (no scope)
   * only for the no-admin/system context.
   */
  private scopeLocationId(
    admin?: AdminJwtPayload,
    regionLocationId?: number,
  ): number | undefined {
    if (!admin) return undefined;
    // A super admin may view another region's warehouse via regionLocationId.
    if (admin.adminRole === "super" && regionLocationId != null) {
      return regionLocationId;
    }
    return admin.warehouseLocationId ?? 1;
  }

  async listSuppliers(
    query: ProcurementListQueryDto = {},
    admin?: AdminJwtPayload,
  ) {
    const rows = await this.reads.listSuppliers();
    // Regional admins restock only from HQ, so they only ever see the HQ supplier.
    const scoped =
      admin?.adminRole === "staff"
        ? rows.filter((row) => row.code === "HQ_SUPPLIER")
        : rows;
    const filtered = scoped.filter((row) => {
      const matchesStatus =
        !query.status ||
        query.status.toLowerCase() === "all" ||
        (query.status.toLowerCase() === "active" && row.isActive) ||
        (query.status.toLowerCase() === "inactive" && !row.isActive);

      return (
        matchesStatus &&
        this.matchesSearch(query.search, [
          row.name,
          row.code,
          row.contactPerson,
          row.email,
          row.phone,
          row.city,
          row.gstin,
        ])
      );
    });

    return this.paginate(filtered, query);
  }

  async listSupplierTerms(query: ProcurementListQueryDto = {}) {
    const rows = await this.reads.listSupplierTerms(query);
    const inventory = await this.inventoryItems.getInventoryItemSummaries(
      rows.map((row) => row.inventoryItemId),
    );
    const inventoryById = new Map(inventory.map((item) => [item.id, item]));

    const enriched = rows.map((row) => ({
      ...row,
      inventoryItem: inventoryById.get(row.inventoryItemId)
        ? {
            id: inventoryById.get(row.inventoryItemId)!.id,
            name: inventoryById.get(row.inventoryItemId)!.name,
            sku: inventoryById.get(row.inventoryItemId)!.sku,
          }
        : null,
    }));

    const filtered = enriched.filter((row) =>
      this.matchesSearch(query.search, [
        row.supplierSku,
        row.supplier?.name,
        row.supplier?.code,
        row.inventoryItem?.name,
        row.inventoryItem?.sku,
      ]),
    );

    return this.paginate(filtered, query);
  }

  async listPurchaseOrders(
    query: ProcurementListQueryDto = {},
    admin?: AdminJwtPayload,
    regionLocationId?: number,
  ) {
    const orders = await this.reads.listPurchaseOrders(query, {
      locationId: this.scopeLocationId(admin, regionLocationId),
    });
    const enriched = await this.enrichPurchaseOrders(orders);
    return this.paginate(
      enriched.filter((order) =>
        this.matchesSearch(query.search, [
          `PO ${order.id}`,
          order.referenceNo,
          order.supplier?.name,
          order.supplier?.code,
          ...order.lines.flatMap((line) => [
            line.inventoryItem?.name,
            line.inventoryItem?.sku,
          ]),
        ]),
      ),
      query,
    );
  }

  async getPurchaseOrderById(id: number, admin?: AdminJwtPayload) {
    const order = await this.enrichPurchaseOrderById(id);
    if (!order) return null;
    const scope = this.scopeLocationId(admin);
    if (scope != null && order.locationId !== scope) return null;
    return order;
  }

  async listPurchaseReceipts(
    query: ProcurementListQueryDto = {},
    admin?: AdminJwtPayload,
    regionLocationId?: number,
  ) {
    const receipts = await this.reads.listPurchaseReceipts(query, {
      locationId: this.scopeLocationId(admin, regionLocationId),
    });
    const inventory = await this.inventoryItems.getInventoryItemSummaries(
      receipts.flatMap((receipt) =>
        receipt.lines.map((line) => line.inventoryItemId),
      ),
    );
    const inventoryById = new Map(inventory.map((item) => [item.id, item]));

    const enriched = receipts.map((receipt) => ({
      ...receipt,
      lines: receipt.lines.map((line) => ({
        ...line,
        inventoryItem: inventoryById.get(line.inventoryItemId)
          ? {
              id: inventoryById.get(line.inventoryItemId)!.id,
              name: inventoryById.get(line.inventoryItemId)!.name,
              sku: inventoryById.get(line.inventoryItemId)!.sku,
            }
          : null,
      })),
    }));

    const filtered = enriched.filter((receipt) =>
      this.matchesSearch(query.search, [
        `Receipt ${receipt.id}`,
        `PO ${receipt.purchaseOrderId}`,
        receipt.supplier?.name,
        ...receipt.lines.flatMap((line) => [
          line.inventoryItem?.name,
          line.inventoryItem?.sku,
        ]),
      ]),
    );

    return this.paginate(filtered, query);
  }

  async listReplenishmentDrafts(
    query: ProcurementListQueryDto = {},
    admin?: AdminJwtPayload,
    regionLocationId?: number,
  ) {
    const rows = await this.reads.listPurchaseOrders(query, {
      draftOnly: true,
      locationId: this.scopeLocationId(admin, regionLocationId),
    });
    const filtered = await this.enrichPurchaseOrders(rows);
    return this.paginate(
      filtered.filter(
        (row) =>
          row.status === PurchaseOrderStatus.DRAFT &&
          this.matchesSearch(query.search, [
            `Draft ${row.id}`,
            row.referenceNo,
            row.supplier?.name,
            row.supplier?.code,
            ...row.lines.flatMap((line) => [
              line.inventoryItem?.name,
              line.inventoryItem?.sku,
            ]),
          ]),
      ),
      query,
    );
  }

  private async enrichPurchaseOrderById(id: number) {
    const order = await this.reads.findPurchaseOrderById(id);
    if (!order) {
      return null;
    }

    const [summary] = await this.enrichPurchaseOrders([order]);
    return summary ?? null;
  }

  private async enrichPurchaseOrders(
    orders: Awaited<
      ReturnType<ProcurementReadRepository["listPurchaseOrders"]>
    >,
  ) {
    if (orders.length === 0) {
      return [];
    }

    const inventory = await this.inventoryItems.getInventoryItemSummaries(
      orders.flatMap((order) =>
        order.lines.map((line) => line.inventoryItemId),
      ),
    );
    const inventoryById = new Map(inventory.map((item) => [item.id, item]));

    return orders.map((order) => ({
      ...order,
      lines: order.lines.map((line) => ({
        ...line,
        inventoryItem: inventoryById.get(line.inventoryItemId)
          ? {
              id: inventoryById.get(line.inventoryItemId)!.id,
              name: inventoryById.get(line.inventoryItemId)!.name,
              sku: inventoryById.get(line.inventoryItemId)!.sku,
            }
          : null,
      })),
      receipts: order.receipts.map((receipt) => ({
        ...receipt,
        lines: receipt.lines.map((line) => ({
          ...line,
          inventoryItem: inventoryById.get(line.inventoryItemId)
            ? {
                id: inventoryById.get(line.inventoryItemId)!.id,
                name: inventoryById.get(line.inventoryItemId)!.name,
                sku: inventoryById.get(line.inventoryItemId)!.sku,
              }
            : null,
        })),
      })),
    }));
  }

  private paginate<T>(rows: T[], query: ProcurementListQueryDto) {
    const page = Math.max(1, Number(query.page ?? 1));
    const limit = Math.max(1, Number(query.limit ?? 20));
    const start = (page - 1) * limit;
    return {
      rows: rows.slice(start, start + limit),
      total: rows.length,
      page,
      limit,
    };
  }

  private matchesSearch(
    query: string | undefined,
    values: Array<string | number | null | undefined>,
  ) {
    const search = query?.trim().toLowerCase();
    if (!search) {
      return true;
    }

    return values.some((value) =>
      String(value ?? "")
        .toLowerCase()
        .includes(search),
    );
  }
}
