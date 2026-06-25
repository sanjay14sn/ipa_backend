import { Injectable } from "@nestjs/common";
import { AdminRepository } from "../../infrastructure/repositories/admin.repository";
import { FranchiseRepository } from "@franchise-network/infrastructure/repositories/franchise.repository";
import { OrderQueryService } from "@order-management/application/services/order-query.service";
import { ShipmentRepository } from "@fulfillment/infrastructure/repositories/shipment.repository";
import { ProcurementReadRepository } from "@procurement/infrastructure/repositories/procurement-read.repository";
import { InventoryQueryService } from "@inventory-management/application/services/inventory-query.service";

const CENTRAL_LOCATION_ID = 1;

type RegionDescriptor = {
  adminId: number;
  adminName: string;
  /** null = the central / HQ region owned by the super admin (unstaffed states). */
  state: string | null;
  isCentral: boolean;
  warehouseLocationId: number;
};

/**
 * Super-admin-only, READ-ONLY oversight of every region. Deliberately bypasses
 * the owner-scoped operations reads (which now restrict each admin — super
 * included — to their own region): it aggregates ALL regions in single passes
 * and buckets by franchise→region / warehouse→region.
 */
@Injectable()
export class RegionTrackingQueryService {
  constructor(
    private readonly admins: AdminRepository,
    private readonly franchises: FranchiseRepository,
    private readonly orders: OrderQueryService,
    private readonly shipments: ShipmentRepository,
    private readonly procurementReads: ProcurementReadRepository,
    private readonly inventory: InventoryQueryService,
  ) {}

  private statusOf(row: unknown): string {
    const r = row as { adminStatus?: unknown; status?: unknown };
    return String(r?.adminStatus ?? r?.status ?? "Unknown");
  }

  private bump(map: Record<string, number>, key: string): void {
    map[key] = (map[key] ?? 0) + 1;
  }

  private async loadRegions(): Promise<{
    regions: RegionDescriptor[];
    byAdminId: Map<number, RegionDescriptor>;
    centralAdminId: number | null;
  }> {
    const [staff, superAdmin] = await Promise.all([
      this.admins.findActiveStaff(),
      this.admins.findActiveSuperAdmin(),
    ]);
    const regions: RegionDescriptor[] = [];
    if (superAdmin) {
      regions.push({
        adminId: superAdmin.id,
        adminName: superAdmin.name,
        state: null,
        isCentral: true,
        warehouseLocationId:
          superAdmin.warehouseLocationId ?? CENTRAL_LOCATION_ID,
      });
    }
    for (const a of staff) {
      regions.push({
        adminId: a.id,
        adminName: a.name,
        state: a.state ?? null,
        isCentral: false,
        warehouseLocationId: a.warehouseLocationId ?? CENTRAL_LOCATION_ID,
      });
    }
    return {
      regions,
      byAdminId: new Map(regions.map((r) => [r.adminId, r])),
      centralAdminId: superAdmin?.id ?? null,
    };
  }

  /** franchiseId → owning region's adminId (unassigned / unknown ⇒ central). */
  private async franchiseToAdminMap(
    byAdminId: Map<number, RegionDescriptor>,
    centralAdminId: number | null,
  ): Promise<Map<string, number>> {
    const page = await this.franchises.findAllPaginated({
      page: 1,
      limit: 10_000,
    });
    const map = new Map<string, number>();
    for (const f of (page.rows ?? []) as Array<{
      id: string;
      assignedAdminId?: number | null;
    }>) {
      const assigned = f.assignedAdminId ?? null;
      const adminId =
        assigned != null && byAdminId.has(assigned)
          ? assigned
          : centralAdminId;
      if (adminId != null) map.set(String(f.id), adminId);
    }
    return map;
  }

  async getRegionSummaries() {
    const { regions, byAdminId, centralAdminId } = await this.loadRegions();
    const franchiseToAdmin = await this.franchiseToAdminMap(
      byAdminId,
      centralAdminId,
    );
    const locationToAdmin = new Map<number, number>();
    for (const r of regions) {
      if (!locationToAdmin.has(r.warehouseLocationId)) {
        locationToAdmin.set(r.warehouseLocationId, r.adminId);
      }
    }

    const acc = new Map<
      number,
      {
        orders: Record<string, number>;
        shipments: Record<string, number>;
        poByStatus: Record<string, number>;
        receipts: number;
      }
    >();
    for (const r of regions) {
      acc.set(r.adminId, {
        orders: {},
        shipments: {},
        poByStatus: {},
        receipts: 0,
      });
    }

    const [orderPage, shipmentRows, pos, receipts] = await Promise.all([
      this.orders.listForAdmin({ page: 1, limit: 100_000 }),
      this.shipments.findFiltered({}),
      this.procurementReads.listPurchaseOrders({}),
      this.procurementReads.listPurchaseReceipts({}),
    ]);

    for (const row of (orderPage.rows ?? []) as Array<{
      franchiseId?: string;
    }>) {
      const adminId = franchiseToAdmin.get(String(row.franchiseId));
      const a = adminId != null ? acc.get(adminId) : undefined;
      if (a) this.bump(a.orders, this.statusOf(row));
    }
    for (const row of shipmentRows as Array<{ franchiseId?: string }>) {
      const adminId = franchiseToAdmin.get(String(row.franchiseId));
      const a = adminId != null ? acc.get(adminId) : undefined;
      if (a) this.bump(a.shipments, this.statusOf(row));
    }
    const poLocationById = new Map<number, number>();
    for (const po of pos) {
      const locId = po.locationId ?? CENTRAL_LOCATION_ID;
      poLocationById.set(po.id, locId);
      const adminId = locationToAdmin.get(locId);
      const a = adminId != null ? acc.get(adminId) : undefined;
      if (a) this.bump(a.poByStatus, String(po.status));
    }
    for (const rc of receipts) {
      const locId =
        poLocationById.get(rc.purchaseOrderId) ?? CENTRAL_LOCATION_ID;
      const adminId = locationToAdmin.get(locId);
      const a = adminId != null ? acc.get(adminId) : undefined;
      if (a) a.receipts += 1;
    }

    const stockByAdmin = new Map<
      number,
      { items: number; lowStock: number; outOfStock: number }
    >();
    await Promise.all(
      regions.map(async (r) => {
        const items = (await this.inventory.listAll(
          r.warehouseLocationId,
        )) as Array<{
          onHandQty?: number;
          availableQty?: number;
          reorderPoint?: number;
        }>;
        let low = 0;
        let out = 0;
        for (const it of items) {
          const onHand = Number(it.onHandQty ?? 0);
          const avail = Number(it.availableQty ?? onHand);
          const reorder = Number(it.reorderPoint ?? 0);
          if (onHand <= 0) out += 1;
          else if (avail <= reorder) low += 1;
        }
        stockByAdmin.set(r.adminId, {
          items: items.length,
          lowStock: low,
          outOfStock: out,
        });
      }),
    );

    const sum = (m: Record<string, number>) =>
      Object.values(m).reduce((s, n) => s + n, 0);

    return regions.map((r) => {
      const a = acc.get(r.adminId)!;
      return {
        adminId: r.adminId,
        adminName: r.adminName,
        state: r.state,
        isCentral: r.isCentral,
        warehouseLocationId: r.warehouseLocationId,
        orders: { total: sum(a.orders), byStatus: a.orders },
        shipments: { total: sum(a.shipments), byStatus: a.shipments },
        inbound: {
          purchaseOrders: sum(a.poByStatus),
          poByStatus: a.poByStatus,
          receipts: a.receipts,
        },
        stock: stockByAdmin.get(r.adminId) ?? {
          items: 0,
          lowStock: 0,
          outOfStock: 0,
        },
      };
    });
  }

  async getRegionDetail(adminId: number) {
    const { byAdminId, centralAdminId } = await this.loadRegions();
    const region = byAdminId.get(adminId);
    if (!region) return null;

    const franchiseToAdmin = await this.franchiseToAdminMap(
      byAdminId,
      centralAdminId,
    );
    const franchiseIds = new Set(
      [...franchiseToAdmin.entries()]
        .filter(([, aid]) => aid === adminId)
        .map(([fid]) => fid),
    );

    const [orderPage, shipmentRows, pos, receipts, stock] = await Promise.all([
      this.orders.listForAdmin({ page: 1, limit: 100_000 }),
      this.shipments.findFiltered({}),
      this.procurementReads.listPurchaseOrders(
        {},
        { locationId: region.warehouseLocationId },
      ),
      this.procurementReads.listPurchaseReceipts(
        {},
        { locationId: region.warehouseLocationId },
      ),
      this.inventory.listAll(region.warehouseLocationId),
    ]);

    const orders = ((orderPage.rows ?? []) as Array<{ franchiseId?: string }>)
      .filter((r) => franchiseIds.has(String(r.franchiseId)))
      .slice(0, 200);
    const shipments = (shipmentRows as Array<{ franchiseId?: string }>)
      .filter((r) => franchiseIds.has(String(r.franchiseId)))
      .slice(0, 200);

    return {
      region,
      orders,
      shipments,
      purchaseOrders: pos.slice(0, 200),
      receipts: receipts.slice(0, 200),
      stock: (stock as unknown[]).slice(0, 500),
    };
  }
}
