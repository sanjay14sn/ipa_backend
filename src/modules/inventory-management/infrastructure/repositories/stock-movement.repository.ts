import { Inject, Injectable } from "@nestjs/common";
import { Op, Sequelize, Transaction, literal } from "@sequelize/core";
import { BaseRepository } from "@shared/repository/base.repository";
import { StockMovementReason } from "@shared/enums/domain.enums";
import type {
  StockMovementDraft,
  StockMovementRecorder,
} from "../../index-contracts";
import { StockMovement } from "../persistence/stock-movement.model";
import { StockMovementAggregate } from "../../domain/entities/stock-movement.aggregate";
import { StockMovementMapper } from "../mappers/stock-movement.mapper";

export type StockMovementPageQuery = {
  inventoryItemId: number;
  locationId: number;
  from: Date;
  to: Date;
  movementType?: StockMovementReason;
  page: number;
  limit: number;
};

export type MovementTypeSummary = {
  inventoryItemId: number;
  movementType: StockMovementReason;
  /** Sum of positive deltas for this item+type in the range (0 if none). */
  increaseQty: number;
  /** Sum of negative deltas (signed, <= 0) for this item+type in the range. */
  decreaseQty: number;
};

@Injectable()
export class StockMovementRepository
  extends BaseRepository<StockMovement, number>
  implements StockMovementRecorder
{
  constructor(@Inject("SEQUELIZE") sequelize: Sequelize) {
    super(StockMovement, sequelize);
  }

  /**
   * Append ledger rows inside the caller's transaction. Serves both the
   * in-module writers and, as STOCK_MOVEMENT_RECORDER, the fulfillment
   * delivery flow. Zero-delta drafts are the caller's bug — the aggregate
   * rejects them so a silent no-op row can never land in the ledger.
   */
  async recordMovements(
    drafts: StockMovementDraft[],
    opts: { transaction: unknown },
  ): Promise<void> {
    if (!drafts.length) return;
    const rows = drafts.map((draft) =>
      StockMovementMapper.toPersistence(
        StockMovementAggregate.create({
          inventoryItemId: draft.inventoryItemId,
          locationId: draft.locationId,
          movementType: draft.movementType,
          bucket: draft.bucket,
          deltaQty: draft.deltaQty,
          onHandAfter: draft.onHandAfter ?? null,
          orderId: draft.orderId ?? null,
          shipmentId: draft.shipmentId ?? null,
          purchaseReceiptId: draft.purchaseReceiptId ?? null,
          stockAdjustmentId: draft.stockAdjustmentId ?? null,
          actorAdminId: draft.actorAdminId ?? null,
          note: draft.note ?? null,
          backfilled: false,
        }),
      ),
    );
    await (this.model as any).bulkCreate(rows as any, {
      transaction: opts.transaction as Transaction,
    });
  }

  /**
   * Per-item, per-movement-type quantity totals over a range (all buckets —
   * the type itself says whether it moves on-hand stock or committed demand).
   * Item+type pairs with no movements are simply absent (callers fall back
   * to zeros).
   */
  async summarizeByItemAndType(query: {
    inventoryItemIds: number[];
    locationId: number;
    from: Date;
    to: Date;
  }): Promise<MovementTypeSummary[]> {
    if (!query.inventoryItemIds.length) return [];
    const rows = (await (this.model as any).findAll({
      // One group row per item x movement type, so this is an exact bound.
      limit:
        query.inventoryItemIds.length *
        Object.values(StockMovementReason).length,
      attributes: [
        "inventoryItemId",
        "movementType",
        [
          literal(`COALESCE(SUM("deltaQty") FILTER (WHERE "deltaQty" > 0), 0)`),
          "increaseQty",
        ],
        [
          literal(`COALESCE(SUM("deltaQty") FILTER (WHERE "deltaQty" < 0), 0)`),
          "decreaseQty",
        ],
      ],
      where: {
        inventoryItemId: { [Op.in]: query.inventoryItemIds },
        locationId: query.locationId,
        occurredAt: { [Op.gte]: query.from, [Op.lte]: query.to },
      },
      group: ["inventoryItemId", "movementType"],
      // Must order by grouped columns: with `limit` set, Sequelize injects
      // ORDER BY the primary key when no order is given, which Postgres
      // rejects inside GROUP BY.
      order: [
        ["inventoryItemId", "ASC"],
        ["movementType", "ASC"],
      ],
      raw: true,
    })) as Array<Record<string, unknown>>;
    return rows.map((row) => ({
      inventoryItemId: Number(row.inventoryItemId),
      movementType: row.movementType as StockMovementReason,
      increaseQty: Number(row.increaseQty ?? 0),
      decreaseQty: Number(row.decreaseQty ?? 0),
    }));
  }

  async findPaginatedByItem(query: StockMovementPageQuery): Promise<{
    rows: StockMovementAggregate[];
    total: number;
  }> {
    const where: Record<string, unknown> = {
      inventoryItemId: query.inventoryItemId,
      locationId: query.locationId,
      occurredAt: { [Op.gte]: query.from, [Op.lte]: query.to },
    };
    if (query.movementType) {
      where.movementType = query.movementType;
    }
    const { count, rows } = await (this.model as any).findAndCountAll({
      where,
      order: [
        ["occurredAt", "DESC"],
        ["id", "DESC"],
      ],
      limit: query.limit,
      offset: (query.page - 1) * query.limit,
    });
    return {
      rows: (rows as StockMovement[]).map((r) => StockMovementMapper.toDomain(r)),
      total: count as number,
    };
  }
}
