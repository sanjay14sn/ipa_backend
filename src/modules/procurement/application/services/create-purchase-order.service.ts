import { Injectable } from "@nestjs/common";
import { Inject } from "@nestjs/common";
import { PurchaseOrderStatus } from "@shared/enums/domain.enums";
import type { AdminJwtPayload } from "@infra/auth/auth.types";
import { ErrorException } from "@shared/errors/error-exception";
import { CreatePurchaseOrderDto } from "../dto/create-purchase-order.dto";
import { PurchaseOrderAggregate } from "../../domain/entities/purchase-order.aggregate";
import {
  IPurchaseOrderRepository,
  PURCHASE_ORDER_REPOSITORY,
} from "../../domain/interfaces/i-purchase-order.repository";
import {
  ISupplierRepository,
  SUPPLIER_REPOSITORY,
} from "../../domain/interfaces/i-supplier.repository";

/** Sentinel supplier code representing HQ / central warehouse for regional restock POs. */
export const HQ_SUPPLIER_CODE = "HQ_SUPPLIER";

@Injectable()
export class CreatePurchaseOrderService {
  constructor(
    @Inject(PURCHASE_ORDER_REPOSITORY)
    private readonly orders: IPurchaseOrderRepository,
    @Inject(SUPPLIER_REPOSITORY)
    private readonly suppliers: ISupplierRepository,
  ) {}

  async execute(dto: CreatePurchaseOrderDto, admin: AdminJwtPayload) {
    const totalCost = dto.lines.reduce(
      (sum, line) => sum + line.orderedQty * line.unitCost,
      0,
    );

    // Regional (staff) admins restock from HQ into their own warehouse: the
    // supplier is forced to the single HQ supplier and the destination is their
    // warehouse, ignoring any client-supplied supplier/location. Super admins
    // raise normal POs against real suppliers into the central warehouse (1).
    let supplierId = dto.supplierId;
    let locationId = 1;
    if (admin.adminRole === "staff") {
      const hq = await this.suppliers.findByCode(HQ_SUPPLIER_CODE);
      if (!hq) {
        throw new ErrorException(
          "BAD_REQUEST",
          "HQ supplier is not configured",
        );
      }
      supplierId = hq.toProps().id!;
      locationId = admin.warehouseLocationId ?? 1;
    }

    return this.orders.create(
      PurchaseOrderAggregate.create({
        supplierId,
        referenceNo: dto.referenceNo ?? null,
        status: PurchaseOrderStatus.CONFIRMED,
        totalCost,
        expectedDeliveryAt: dto.expectedDeliveryAt ?? null,
        notes: dto.notes ?? null,
        createdBy: admin.sub,
        locationId,
        lines: dto.lines.map((line) => ({
          inventoryItemId: line.inventoryItemId,
          orderedQty: line.orderedQty,
          receivedQty: 0,
          unitCost: line.unitCost,
        })),
      }),
    );
  }
}
