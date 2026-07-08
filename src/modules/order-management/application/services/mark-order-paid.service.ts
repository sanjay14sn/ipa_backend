import { Injectable } from "@nestjs/common";
import { TransactionService } from "@infra/database/transaction.service";
import type { AdminJwtPayload } from "@infra/auth/auth.types";
import { DomainEvent } from "@shared/events/domain-events.enum";
import { OutboxPublisherService } from "@shared/events/outbox-publisher.service";
import { OrderPaymentStatus } from "@shared/enums/domain.enums";
import { FranchiseNetworkReadFacade } from "@franchise-network/application/services/franchise-network-read.facade";
import { OrderNotFoundError } from "../../order-management.errors";
import { OrderRepository } from "../../infrastructure/repositories/order.repository";
import { buildOrderPaidEvent } from "../utils/build-order-paid-event";
import { OrderQueryService } from "./order-query.service";

@Injectable()
export class MarkOrderPaidService {
  constructor(
    private readonly orders: OrderRepository,
    private readonly outbox: OutboxPublisherService,
    private readonly orderQueries: OrderQueryService,
    private readonly transactions: TransactionService,
    private readonly franchiseReads: FranchiseNetworkReadFacade,
  ) {}

  async execute(orderId: number, admin?: AdminJwtPayload) {
    await this.orderQueries.assertAdminCanAccessOrder(orderId, admin);

    const { saved, event } = await this.transactions.run(async (t) => {
      const order = await this.orders.findAggregateByIdForUpdate(orderId, t);
      if (!order) throw new OrderNotFoundError();
      const props = order.toProps();
      if (props.paymentStatus === OrderPaymentStatus.FREE) {
        return { saved: order, event: null };
      }
      if (props.paymentStatus === OrderPaymentStatus.PAID) {
        // Already PAID: don't touch the order, but re-publish ORDER_PAID so a
        // lost delivery (e.g. an order stuck PENDING_ALLOCATION) has a manual
        // re-drive path. The allocation consumer's idempotency tombstone makes
        // a duplicate delivery a no-op.
        const locationId =
          await this.franchiseReads.resolveWarehouseLocationIdForFranchise(
            props.franchiseId,
          );
        // Persist the resolved allocation location (F29) so delivery
        // decrements the same warehouse the allocation reserved at.
        await this.orders.setAllocationLocation(props.id!, locationId, t);
        return { saved: order, event: buildOrderPaidEvent(order, locationId) };
      }
      const paid = order.markPaid();
      const saved = await this.orders.updateAggregate(paid, { transaction: t });
      const locationId =
        await this.franchiseReads.resolveWarehouseLocationIdForFranchise(
          saved!.toProps().franchiseId,
        );
      // Persist the resolved allocation location (F29) in the same txn.
      await this.orders.setAllocationLocation(props.id!, locationId, t);
      return { saved, event: buildOrderPaidEvent(saved!, locationId) };
    });

    if (event) {
      await this.outbox.publish({
        eventName: DomainEvent.ORDER_MANAGEMENT_ORDER_PAID,
        aggregateName: "order",
        aggregateId: saved!.toProps().id!,
        payload: event as any,
      });
    }

    return saved;
  }
}
