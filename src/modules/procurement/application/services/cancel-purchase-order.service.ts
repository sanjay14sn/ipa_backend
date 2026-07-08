import { Inject, Injectable } from "@nestjs/common";
import { PurchaseOrderNotFoundError } from "../../procurement.errors";
import {
  IPurchaseOrderRepository,
  PURCHASE_ORDER_REPOSITORY,
} from "../../domain/interfaces/i-purchase-order.repository";

/**
 * DRAFT | CONFIRMED → CANCELLED (audit F26). Killing a stuck replenishment
 * draft also un-mutes future low-stock signals for its item (the dedupe
 * matches open DRAFTs only).
 */
@Injectable()
export class CancelPurchaseOrderService {
  constructor(
    @Inject(PURCHASE_ORDER_REPOSITORY)
    private readonly orders: IPurchaseOrderRepository,
  ) {}

  async execute(purchaseOrderId: number) {
    const order = await this.orders.findById(purchaseOrderId);
    if (!order) throw new PurchaseOrderNotFoundError();
    const cancelled = order.cancel();
    const saved = await this.orders.update(cancelled);
    return saved.toProps();
  }
}
