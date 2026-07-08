import { Injectable, Logger } from "@nestjs/common";
import { TransactionService } from "@infra/database/transaction.service";
import { OrderRepository } from "../../infrastructure/repositories/order.repository";

/**
 * Applies a completed refund to the order's books: PAID → REFUNDED (F2/F25
 * adjacency — without this, refunded orders display PAID forever). No-ops for
 * orphan refunds (no order) and on replay (already REFUNDED).
 */
@Injectable()
export class MarkOrderRefundedService {
  private readonly logger = new Logger(MarkOrderRefundedService.name);

  constructor(
    private readonly orders: OrderRepository,
    private readonly transactions: TransactionService,
  ) {}

  async execute(orderId: number | null | undefined) {
    if (orderId == null) return null;
    return this.transactions.run(async (t) => {
      const order = await this.orders.findAggregateByIdForUpdate(orderId, t);
      if (!order) {
        this.logger.warn(
          `payment-refunded: order ${orderId} not found — nothing to mark`,
        );
        return null;
      }
      const refunded = order.markRefunded();
      if (refunded === order) return order;
      await this.orders.updateAggregate(refunded, { transaction: t });
      return refunded;
    });
  }
}
