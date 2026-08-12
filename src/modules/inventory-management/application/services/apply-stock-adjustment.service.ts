import { Injectable } from "@nestjs/common";
import { DomainEvent } from "@shared/events/domain-events.enum";
import { InventoryManagementStockAdjustedEvent } from "@shared/events/domain-events.classes";
import { OutboxPublisherService } from "@shared/events/outbox-publisher.service";
import { TransactionService } from "@infra/database/transaction.service";
import { ErrorException } from "@shared/errors/error-exception";
import {
  StockAdjustmentReasonType,
  StockMovementBucket,
  StockMovementReason,
} from "@shared/enums/domain.enums";
import { InventoryBalanceAggregate } from "../../domain/entities/inventory-balance.aggregate";
import {
  STOCK_ADJUSTMENT_REASON_LABELS,
  StockAdjustmentAggregate,
} from "../../domain/entities/stock-adjustment.aggregate";
import { InventoryBalanceRepository } from "../../infrastructure/repositories/inventory-balance.repository";
import { StockAdjustmentRepository } from "../../infrastructure/repositories/stock-adjustment.repository";
import { StockMovementRepository } from "../../infrastructure/repositories/stock-movement.repository";

export type ApplyStockAdjustmentInput = {
  inventoryItemId: number;
  locationId: number;
  deltaQty: number;
  reasonType: StockAdjustmentReasonType;
  /** Optional details; required when reasonType is OTHER. */
  reason?: string | null;
  unitCost?: number | null;
  adjustedBy: number;
};

@Injectable()
export class ApplyStockAdjustmentService {
  constructor(
    private readonly balances: InventoryBalanceRepository,
    private readonly stockAdjustments: StockAdjustmentRepository,
    private readonly outbox: OutboxPublisherService,
    private readonly transactions: TransactionService,
    private readonly movements: StockMovementRepository,
  ) {}

  async execute(
    input: ApplyStockAdjustmentInput,
  ): Promise<{ stockAdjustmentId: number }> {
    const unitCost =
      input.unitCost === undefined || input.unitCost === null
        ? null
        : input.unitCost;
    const details = input.reason?.trim() ? input.reason.trim() : null;

    // Validate the audit-row invariants up front so we fail fast before
    // any DB work. The aggregate also enforces these.
    const adjustmentDraft = StockAdjustmentAggregate.create({
      inventoryItemId: input.inventoryItemId,
      locationId: input.locationId,
      deltaQty: input.deltaQty,
      reasonType: input.reasonType,
      reason: details,
      unitCost,
      adjustedBy: input.adjustedBy,
    });

    // Self-contained ledger note: "Damaged — monsoon leakage" / "Opening stock".
    const reasonLabel = STOCK_ADJUSTMENT_REASON_LABELS[input.reasonType];
    const movementNote = (
      details ? `${reasonLabel} — ${details}` : reasonLabel
    ).slice(0, 500);

    const stockAdjustmentId = await this.transactions.run(async (t) => {
      let current = await this.balances.findByItemAndLocationForUpdate(
        input.inventoryItemId,
        input.locationId,
        t,
      );

      if (current === null) {
        if (input.deltaQty < 0) {
          throw new ErrorException(
            "BAD_REQUEST",
            "No inventory balance exists to adjust negatively",
          );
        }
        current = await this.balances.createAggregate(
          InventoryBalanceAggregate.create({
            inventoryItemId: input.inventoryItemId,
            locationId: input.locationId,
            onHandQty: 0,
            reservedQty: 0,
            onOrderQty: 0,
            weightedAverageCost: 0,
          }),
          { transaction: t },
        );
      }

      // Entity enforces non-negative onHand invariant on negative deltas
      // and the deltaQty !== 0 invariant.
      const next = current.adjust(
        input.deltaQty,
        unitCost === null ? undefined : unitCost,
      );

      await this.balances.updateAggregate(next, { transaction: t });

      const saved = await this.stockAdjustments.createAggregate(
        adjustmentDraft,
        { transaction: t },
      );

      const savedId = saved.toProps().id!;
      await this.movements.recordMovements(
        [
          {
            inventoryItemId: input.inventoryItemId,
            locationId: input.locationId,
            movementType: StockMovementReason.MANUAL_ADJUSTMENT,
            bucket: StockMovementBucket.ON_HAND,
            deltaQty: input.deltaQty,
            onHandAfter: next.toProps().onHandQty,
            stockAdjustmentId: savedId,
            actorAdminId: input.adjustedBy,
            note: movementNote,
          },
        ],
        { transaction: t },
      );

      return savedId;
    });

    // Publish OUTSIDE the transaction. The backorder-replenish listener
    // opens its own transaction and locks the same balance row with
    // `findByItemAndLocationForUpdate`; if we publish while still
    // holding our lock, `emitAsync` waits for the listener and the
    // listener waits for our lock to release — a logical deadlock that
    // ends with the listener never running. Matches the pattern in
    // ApplyProcurementReceiptService.
    if (input.deltaQty > 0) {
      const payload = new InventoryManagementStockAdjustedEvent(
        stockAdjustmentId,
        input.inventoryItemId,
        input.locationId,
        input.deltaQty,
        input.adjustedBy,
      );
      await this.outbox.publish({
        eventName: DomainEvent.INVENTORY_MANAGEMENT_STOCK_ADJUSTED,
        aggregateName: "stock-adjustment",
        aggregateId: stockAdjustmentId,
        payload: payload as any,
      });
    }

    return { stockAdjustmentId };
  }
}
