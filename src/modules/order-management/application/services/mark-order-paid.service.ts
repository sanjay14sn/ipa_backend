import { Injectable } from "@nestjs/common";
import { TransactionService } from "@infra/database/transaction.service";
import type { AdminJwtPayload } from "@infra/auth/auth.types";
import { DomainEvent } from "@shared/events/domain-events.enum";
import { OrderManagementOrderPaidEvent } from "@shared/events/domain-events.classes";
import { OutboxPublisherService } from "@shared/events/outbox-publisher.service";
import { OrderPaymentStatus } from "@shared/enums/domain.enums";
import { FranchiseNetworkReadFacade } from "@franchise-network/application/services/franchise-network-read.facade";
import { OrderNotFoundError } from "../../order-management.errors";
import { OrderRepository } from "../../infrastructure/repositories/order.repository";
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
      if (
        props.paymentStatus === OrderPaymentStatus.FREE ||
        props.paymentStatus === OrderPaymentStatus.PAID
      ) {
        return { saved: order, event: null };
      }
      const paid = order.markPaid();
      const saved = await this.orders.updateAggregate(paid, { transaction: t });
      const savedProps = saved!.toProps();
      const locationId =
        await this.franchiseReads.resolveWarehouseLocationIdForFranchise(
          savedProps.franchiseId,
        );
      const event = new OrderManagementOrderPaidEvent(
        savedProps.id!,
        savedProps.franchiseId,
        savedProps.franchiseeId,
        savedProps.lines.map((line) => ({
          orderItemId: line.id!,
          inventoryItemId: line.inventoryItemId,
          orderedQty: line.quantity,
          reservedQty: line.reservedQty,
          backorderedQty: line.backorderedQty,
        })),
        locationId,
      );
      return { saved, event };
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
