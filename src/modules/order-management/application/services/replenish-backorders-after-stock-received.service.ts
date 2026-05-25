import { Injectable, Logger } from "@nestjs/common";
import { TransactionService } from "@infra/database/transaction.service";
import { InventoryBalanceRepository } from "@inventory-management/infrastructure/repositories/inventory-balance.repository";
import { InventoryBalanceAggregate } from "@inventory-management/domain/entities/inventory-balance.aggregate";
import { OrderAllocationStatus } from "@shared/enums/domain.enums";
import { DomainEvent } from "@shared/events/domain-events.enum";
import {
  InventoryManagementStockReceivedEvent,
  OrderManagementOrderReadyToShipEvent,
} from "@shared/events/domain-events.classes";
import { OutboxPublisherService } from "@shared/events/outbox-publisher.service";
import { OrderRepository } from "../../infrastructure/repositories/order.repository";
import { OrderLineRepository } from "../../infrastructure/repositories/order-line.repository";

@Injectable()
export class ReplenishBackordersAfterStockReceivedService {
  private readonly logger = new Logger(
    ReplenishBackordersAfterStockReceivedService.name,
  );

  constructor(
    private readonly transactions: TransactionService,
    private readonly balances: InventoryBalanceRepository,
    private readonly orders: OrderRepository,
    private readonly orderLines: OrderLineRepository,
    private readonly outbox: OutboxPublisherService,
  ) {}

  async execute(payload: InventoryManagementStockReceivedEvent): Promise<void> {
    const received = payload.items.filter((i) => i.receivedQty > 0);
    const distinctIds: number[] = [];
    const seen = new Set<number>();
    for (const item of received) {
      if (seen.has(item.inventoryItemId)) continue;
      seen.add(item.inventoryItemId);
      distinctIds.push(item.inventoryItemId);
    }
    if (!distinctIds.length) return;
    await this.replenishForItems(distinctIds);
  }

  /**
   * Public reusable entry point — runs the same FIFO backorder
   * replenishment that runs after a PO receipt, but takes raw inventory
   * item IDs so any context (PO receipt, manual stock adjustment, etc.)
   * can drive it. Caller is responsible for filtering out adjustments
   * that should not trigger replenishment (e.g. negative stock deltas).
   */
  async replenishForItems(inventoryItemIds: number[]): Promise<void> {
    if (!inventoryItemIds.length) return;

    for (const inventoryItemId of inventoryItemIds) {
      await this.transactions.run(async (t) => {
        let currentBalance =
          (await this.balances.findByItemAndLocationForUpdate(
            inventoryItemId,
            1,
            t,
          )) ??
          (await this.balances.createAggregate(
            InventoryBalanceAggregate.create({
              inventoryItemId,
              locationId: 1,
              onHandQty: 0,
              reservedQty: 0,
              onOrderQty: 0,
              weightedAverageCost: 0,
            }),
            { transaction: t },
          ));

        const lines =
          await this.orderLines.findActiveBackorderedLinesForInventoryItems(
            [inventoryItemId],
            t,
          );

        for (const line of lines) {
          let readyToShip: OrderManagementOrderReadyToShipEvent | null = null;
          try {
            const order = await this.orders.findAggregateByIdForUpdate(
              line.orderId,
              t,
            );
            if (!order) {
              this.logger.warn(
                `Skipping backorder replenishment for order line ${line.id}: order ${line.orderId} not found`,
              );
              continue;
            }

            const { balance: nextBal, reservedDelta } =
              currentBalance.reserveFromAvailable(line.backorderedQty);
            if (reservedDelta === 0) break;

            const nextReserved = line.reservedQty + reservedDelta;
            const nextBackordered = line.backorderedQty - reservedDelta;

            const updated = order.applyAllocation([
              {
                orderItemId: line.id,
                reservedQty: nextReserved,
                backorderedQty: nextBackordered,
              },
            ]);

            const saved = await this.orders.updateAggregate(updated, {
              transaction: t,
            });
            if (!saved) {
              this.logger.warn(
                `Skipping backorder replenishment for order line ${line.id}: order ${line.orderId} missing after update`,
              );
              continue;
            }

            await this.balances.updateAggregate(nextBal, { transaction: t });
            currentBalance = nextBal;

            const props = saved.toProps();
            if (props.allocationStatus === OrderAllocationStatus.ALLOCATED) {
              readyToShip = new OrderManagementOrderReadyToShipEvent(
                props.id!,
                props.franchiseId,
                props.franchiseeId,
              );
            }
          } catch (e) {
            this.logger.warn(
              `Skipping backorder replenishment for order line ${line.id}: ${
                e instanceof Error ? e.message : String(e)
              }`,
            );
            continue;
          }

          if (readyToShip) {
            await this.outbox.publish({
              eventName: DomainEvent.ORDER_MANAGEMENT_ORDER_READY_TO_SHIP,
              aggregateName: "order",
              aggregateId: readyToShip.orderId,
              payload: readyToShip as any,
              transaction: t,
            });
          }
        }
      });
    }
  }
}
