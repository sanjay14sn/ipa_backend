import { Inject, Injectable } from "@nestjs/common";
import {
  StockMovementBucket,
  StockMovementReason,
} from "@shared/enums/domain.enums";
import {
  InvalidStockMovementRangeError,
  InventoryItemNotFoundError,
} from "../../inventory-management.errors";
import {
  MAX_PAGE_LIMIT,
  PaginatedResult,
} from "@shared/pagination/pagination.dto";
import {
  ADMIN_DISPLAY_READER,
  type AdminDisplayReader,
} from "@platform-admin/index-contracts";
import {
  ORDER_DISPLAY_READER,
  type OrderDisplayReader,
} from "@order-management/index-contracts";
import {
  RECEIPT_DISPLAY_READER,
  type ReceiptDisplayReader,
} from "@procurement/index-contracts";
import { InventoryItemRepository } from "../../infrastructure/repositories/inventory-item.repository";
import { StockMovementRepository } from "../../infrastructure/repositories/stock-movement.repository";

export type StockMovementQueryInput = {
  inventoryItemId: number;
  fromDate: string;
  toDate: string;
  movementType?: StockMovementReason;
  page?: number;
  limit?: number;
};

export type StockMovementView = {
  id: number;
  occurredAt: Date;
  movementType: StockMovementReason;
  bucket: StockMovementBucket;
  deltaQty: number;
  onHandAfter: number | null;
  note: string | null;
  backfilled: boolean;
  order: {
    id: number;
    referenceId: string;
    franchiseName: string | null;
  } | null;
  receipt: {
    id: number;
    purchaseOrderId: number;
    poReferenceNo: string | null;
    supplierName: string | null;
  } | null;
  actorName: string | null;
};

/** Movement timestamps are business events in IST; range bounds follow suit. */
const IST_OFFSET = "+05:30";
const MAX_RANGE_DAYS = 366;

@Injectable()
export class InventoryMovementsQueryService {
  constructor(
    private readonly inventoryItems: InventoryItemRepository,
    private readonly movements: StockMovementRepository,
    @Inject(ORDER_DISPLAY_READER)
    private readonly orderRefs: OrderDisplayReader,
    @Inject(RECEIPT_DISPLAY_READER)
    private readonly receiptRefs: ReceiptDisplayReader,
    @Inject(ADMIN_DISPLAY_READER)
    private readonly adminRefs: AdminDisplayReader,
  ) {}

  async execute(
    input: StockMovementQueryInput,
    locationId: number,
  ): Promise<PaginatedResult<StockMovementView>> {
    const item = await this.inventoryItems.findById(input.inventoryItemId);
    if (!item) {
      throw new InventoryItemNotFoundError();
    }

    const from = new Date(`${input.fromDate}T00:00:00.000${IST_OFFSET}`);
    const to = new Date(`${input.toDate}T23:59:59.999${IST_OFFSET}`);
    if (Number.isNaN(from.getTime()) || Number.isNaN(to.getTime())) {
      throw new InvalidStockMovementRangeError("Invalid date range");
    }
    if (from > to) {
      throw new InvalidStockMovementRangeError(
        "fromDate must be on or before toDate",
      );
    }
    if (to.getTime() - from.getTime() > MAX_RANGE_DAYS * 24 * 60 * 60 * 1000) {
      throw new InvalidStockMovementRangeError(
        `Date range cannot exceed ${MAX_RANGE_DAYS} days`,
      );
    }

    const page = Math.max(input.page ?? 1, 1);
    const limit = Math.min(Math.max(input.limit ?? 20, 1), MAX_PAGE_LIMIT);

    const { rows, total } = await this.movements.findPaginatedByItem({
      inventoryItemId: input.inventoryItemId,
      locationId,
      from,
      to,
      movementType: input.movementType,
      page,
      limit,
    });

    const props = rows.map((row) => row.toProps());
    const orderIds = props
      .map((p) => p.orderId)
      .filter((id): id is number => id !== null);
    const receiptIds = props
      .map((p) => p.purchaseReceiptId)
      .filter((id): id is number => id !== null);
    const adminIds = props
      .map((p) => p.actorAdminId)
      .filter((id): id is number => id !== null);

    const [orders, receipts, admins] = await Promise.all([
      this.orderRefs.getOrderDisplayRefs(orderIds),
      this.receiptRefs.getReceiptDisplayRefs(receiptIds),
      this.adminRefs.getAdminDisplayRefs(adminIds),
    ]);
    const orderById = new Map(orders.map((o) => [o.orderId, o]));
    const receiptById = new Map(receipts.map((r) => [r.receiptId, r]));
    const adminById = new Map(admins.map((a) => [a.adminId, a]));

    const views: StockMovementView[] = props.map((p) => {
      const order = p.orderId !== null ? orderById.get(p.orderId) : undefined;
      const receipt =
        p.purchaseReceiptId !== null
          ? receiptById.get(p.purchaseReceiptId)
          : undefined;
      const actor =
        p.actorAdminId !== null ? adminById.get(p.actorAdminId) : undefined;
      return {
        id: p.id!,
        occurredAt: p.occurredAt!,
        movementType: p.movementType,
        bucket: p.bucket,
        deltaQty: p.deltaQty,
        onHandAfter: p.onHandAfter,
        note: p.note,
        backfilled: p.backfilled,
        order: order
          ? {
              id: order.orderId,
              referenceId: order.referenceId,
              franchiseName: order.franchiseName,
            }
          : null,
        receipt: receipt
          ? {
              id: receipt.receiptId,
              purchaseOrderId: receipt.purchaseOrderId,
              poReferenceNo: receipt.poReferenceNo,
              supplierName: receipt.supplierName,
            }
          : null,
        actorName: actor?.name ?? null,
      };
    });

    return { rows: views, total, page, limit };
  }
}
