import { Injectable, Logger } from "@nestjs/common";
import { TransactionService } from "@infra/database/transaction.service";
import { InventoryBalanceRepository } from "@inventory-management/infrastructure/repositories/inventory-balance.repository";
import {
  OrderAllocationStatus,
  OrderLifecycleStatus,
  OrderPaymentStatus,
} from "@shared/enums/domain.enums";
import { DomainEvent } from "@shared/events/domain-events.enum";
import {
  OrderManagementOrderPaidEvent,
  OrderManagementOrderReadyToShipEvent,
} from "@shared/events/domain-events.classes";
import { OutboxPublisherService } from "@shared/events/outbox-publisher.service";
import { OrderNotFoundError } from "../../order-management.errors";
import { OrderRepository } from "../../infrastructure/repositories/order.repository";
import { buildOrderPaidEvent } from "../utils/build-order-paid-event";
import { FranchiseNetworkReadFacade } from "@franchise-network/application/services/franchise-network-read.facade";

export type RefreshOrderAllocationResult = {
  orderId: number;
  allocationStatus: OrderAllocationStatus;
  linesUpdated: number;
  totalReservedDelta: number;
  message: string;
};

@Injectable()
export class RefreshOrderAllocationService {
  private readonly logger = new Logger(RefreshOrderAllocationService.name);

  constructor(
    private readonly transactions: TransactionService,
    private readonly balances: InventoryBalanceRepository,
    private readonly orders: OrderRepository,
    private readonly outbox: OutboxPublisherService,
    private readonly franchiseReads: FranchiseNetworkReadFacade,
  ) {}

  async execute(orderId: number): Promise<RefreshOrderAllocationResult> {
    let readyToShip: OrderManagementOrderReadyToShipEvent | null = null;
    let orderPaidRedrive: OrderManagementOrderPaidEvent | null = null;
    let linesUpdated = 0;
    let totalReservedDelta = 0;
    let allocationStatus: OrderAllocationStatus =
      OrderAllocationStatus.PENDING_ALLOCATION;
    let message = "No backordered lines to refresh";

    await this.transactions.run(async (t) => {
      const order = await this.orders.findAggregateByIdForUpdate(orderId, t);
      if (!order) throw new OrderNotFoundError();

      const props = order.toProps();
      allocationStatus = props.allocationStatus;

      if (props.status !== OrderLifecycleStatus.ACTIVE) {
        message = "Order is not active";
        return;
      }
      if (
        props.allocationStatus === OrderAllocationStatus.PENDING_ALLOCATION &&
        props.paymentStatus === OrderPaymentStatus.PAID
      ) {
        // A PAID order stuck PENDING_ALLOCATION means the ORDER_PAID delivery
        // was lost — allocation never ran, so there is nothing to reconcile
        // here. Do NOT touch balances (that would double-count demand);
        // re-publish ORDER_PAID and let the allocation consumer run its
        // normal single-transaction path. Its idempotency tombstone makes a
        // racing duplicate a no-op.
        const locationId =
          await this.franchiseReads.resolveWarehouseLocationIdForFranchise(
            props.franchiseId,
          );
        orderPaidRedrive = buildOrderPaidEvent(order, locationId);
        message = "Re-queued allocation for paid order";
        return;
      }
      if (props.allocationStatus !== OrderAllocationStatus.BACKORDERED) {
        message = `Order is not backordered (status: ${props.allocationStatus})`;
        return;
      }

      const backorderedLines = props.lines.filter(
        (line) => line.backorderedQty > 0 && line.id != null,
      );
      if (backorderedLines.length === 0) {
        message = "No backordered lines to refresh";
        return;
      }

      const locationId =
        await this.franchiseReads.resolveWarehouseLocationIdForFranchise(
          props.franchiseId,
        );

      const lineUpdates: {
        orderItemId: number;
        reservedQty: number;
        backorderedQty: number;
      }[] = [];

      for (const line of backorderedLines) {
        const balance = await this.balances.findByItemAndLocationForUpdate(
          line.inventoryItemId,
          locationId,
          t,
        );
        if (!balance) continue;

        const { reservedDelta } = balance.reserveFromAvailable(
          line.backorderedQty,
        );
        if (reservedDelta === 0) continue;

        lineUpdates.push({
          orderItemId: line.id!,
          reservedQty: line.reservedQty + reservedDelta,
          backorderedQty: line.backorderedQty - reservedDelta,
        });
        linesUpdated += 1;
        totalReservedDelta += reservedDelta;
      }

      if (lineUpdates.length === 0) {
        message = "Inventory still insufficient — no lines could be reserved";
        return;
      }

      const updated = order.applyAllocation(lineUpdates);
      const saved = await this.orders.updateAggregate(updated, {
        transaction: t,
      });
      if (!saved) {
        this.logger.warn(
          `Refresh allocation: order ${orderId} not found after update`,
        );
        return;
      }

      const savedProps = saved.toProps();
      allocationStatus = savedProps.allocationStatus;

      if (savedProps.allocationStatus === OrderAllocationStatus.ALLOCATED) {
        readyToShip = new OrderManagementOrderReadyToShipEvent(
          savedProps.id!,
          savedProps.franchiseId,
          savedProps.franchiseeId,
        );
        message = `Reconciled ${linesUpdated} line(s); order ready to ship`;
      } else {
        message = `Reconciled ${linesUpdated} line(s); order still partially backordered`;
      }
    });

    if (orderPaidRedrive) {
      await this.outbox.publish({
        eventName: DomainEvent.ORDER_MANAGEMENT_ORDER_PAID,
        aggregateName: "order",
        aggregateId: orderId,
        payload: orderPaidRedrive as any,
      });
    }

    if (readyToShip) {
      await this.outbox.publish({
        eventName: DomainEvent.ORDER_MANAGEMENT_ORDER_READY_TO_SHIP,
        aggregateName: "order",
        aggregateId: (readyToShip as OrderManagementOrderReadyToShipEvent)
          .orderId,
        payload: readyToShip as any,
      });
    }

    return {
      orderId,
      allocationStatus,
      linesUpdated,
      totalReservedDelta,
      message,
    };
  }
}
