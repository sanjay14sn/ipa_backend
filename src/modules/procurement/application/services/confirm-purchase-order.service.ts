import { Inject, Injectable } from "@nestjs/common";
import { PurchaseOrderNotFoundError } from "../../procurement.errors";
import {
  IPurchaseOrderRepository,
  PURCHASE_ORDER_REPOSITORY,
} from "../../domain/interfaces/i-purchase-order.repository";

/** DRAFT → CONFIRMED: makes a (replenishment) draft receivable (audit F26). */
@Injectable()
export class ConfirmPurchaseOrderService {
  constructor(
    @Inject(PURCHASE_ORDER_REPOSITORY)
    private readonly orders: IPurchaseOrderRepository,
  ) {}

  async execute(purchaseOrderId: number) {
    const order = await this.orders.findById(purchaseOrderId);
    if (!order) throw new PurchaseOrderNotFoundError();
    const confirmed = order.confirm();
    const saved = await this.orders.update(confirmed);
    return saved.toProps();
  }
}
