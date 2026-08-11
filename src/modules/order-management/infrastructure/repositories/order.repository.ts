import { Inject, Injectable } from "@nestjs/common";
import { Op, Sequelize, Transaction } from "@sequelize/core";
import { BaseRepository } from "@shared/repository/base.repository";
import { OrderFulfillmentStatus } from "@shared/enums/domain.enums";
import type {
  OrderDisplayReader,
  OrderDisplayRef,
} from "../../index-contracts";
import { OrderAggregate } from "../../domain/entities/order.aggregate";
import { OrderMapper } from "../mappers/order.mapper";
import { OrderLineRecord } from "../persistence/order-line.model";
import { OrderRecord } from "../persistence/order.model";

@Injectable()
export class OrderRepository
  extends BaseRepository<OrderRecord, number>
  implements OrderDisplayReader
{
  constructor(@Inject("SEQUELIZE") sequelize: Sequelize) {
    super(OrderRecord, sequelize);
  }

  /** ORDER_DISPLAY_READER: order id → referenceId + franchise name. */
  async getOrderDisplayRefs(orderIds: number[]): Promise<OrderDisplayRef[]> {
    const uniqueIds = [...new Set(orderIds)].filter((id) => Number.isInteger(id));
    if (!uniqueIds.length) return [];
    const rows = await this.findAll({
      where: { id: { [Op.in]: uniqueIds } } as any,
      attributes: ["id", "referenceId"],
      include: [
        { association: "franchise", attributes: ["name"], required: false },
      ],
      limit: uniqueIds.length,
    } as any);
    return rows.map((row) => ({
      orderId: row.id,
      referenceId: row.referenceId,
      franchiseName: row.franchise?.name ?? null,
    }));
  }

  async findFiltered(
    where: Record<string, unknown>,
    options?: { omitInvoicePreview?: boolean },
  ): Promise<OrderRecord[]> {
    const findOpts: Record<string, unknown> = {
      where: where as any,
      order: [["createdAt", "DESC"]],
    };
    if (options?.omitInvoicePreview) {
      findOpts.attributes = { exclude: ["invoicePreview"] };
    }
    return this.findAll(findOpts as any);
  }

  async findByIdsAndFranchise(
    ids: number[],
    franchiseId: string,
    orderType: string,
  ): Promise<OrderRecord[]> {
    if (!ids.length) return [];
    return this.findAll({
      where: {
        id: { [Op.in]: ids },
        franchiseId,
        orderType,
      } as any,
      order: [["createdAt", "DESC"]],
    } as any);
  }

  async findByIds(ids: number[]): Promise<OrderRecord[]> {
    if (!ids.length) return [];
    return this.findAll({ where: { id: { [Op.in]: ids } } as any } as any);
  }

  /** Franchisee-dashboard count: all orders of the franchise. */
  async countForFranchise(franchiseId: string): Promise<number> {
    const n = await OrderRecord.count({ where: { franchiseId } } as any);
    return Number(n);
  }

  async markFulfillmentDelivered(
    orderId: number,
    t: Transaction,
  ): Promise<void> {
    await this.update(
      { id: orderId } as any,
      { fulfillmentStatus: OrderFulfillmentStatus.DELIVERED } as any,
      { transaction: t },
    );
  }

  /**
   * Stamp the warehouse the order's stock is allocated at (F29). Called where
   * the location is resolved (mark-paid / immediate FREE-PAID publish) so
   * delivery can decrement the same location instead of hardcoded 1.
   */
  async setAllocationLocation(
    orderId: number,
    locationId: number,
    t?: Transaction,
  ): Promise<void> {
    await this.update(
      { id: orderId } as any,
      { allocationLocationId: locationId } as any,
      t ? { transaction: t } : undefined,
    );
  }

  async createAggregate(
    order: OrderAggregate,
    options?: { transaction?: Transaction },
  ) {
    const props = order.toProps();
    const row = await super.create(
      OrderMapper.toPersistence(order) as any,
      options as any,
    );
    if (props.lines.length) {
      await OrderLineRecord.bulkCreate(
        props.lines.map((line) => ({
          orderId: row.id,
          inventoryItemId: line.inventoryItemId,
          quantity: line.quantity,
          unitPrice: line.unitPrice,
          totalPrice: line.totalPrice,
          unitNetPrice: line.unitNetPrice ?? line.unitPrice,
          unitGstAmount: line.unitGstAmount ?? 0,
          lineGstAmount: line.lineGstAmount ?? 0,
          lineCategory: line.lineCategory ?? null,
          studentId: line.studentId ?? null,
          instructorId: line.instructorId ?? null,
          reservedQty: line.reservedQty,
          backorderedQty: line.backorderedQty,
          fulfilledQty: line.fulfilledQty,
        })) as any,
        { transaction: options?.transaction } as any,
      );
    }
    return this.findAggregateById(row.id, options);
  }

  async findAggregateById(
    id: number,
    options?: { transaction?: Transaction },
  ) {
    const row = await super.findById(id, {
      transaction: options?.transaction,
    } as any);
    if (!row) return null;
    const lines = (await OrderLineRecord.findAll({
      where: { orderId: id },
      transaction: options?.transaction,
    } as any)) as OrderLineRecord[];
    return OrderMapper.toDomain(row, lines);
  }

  async findAggregateByIdForUpdate(id: number, t: Transaction) {
    const row = await super.findById(id, {
      lock: Transaction.LOCK.UPDATE,
      transaction: t,
    });
    if (!row) return null;
    const lines = (await OrderLineRecord.findAll({
      where: { orderId: id },
      transaction: t,
    } as any)) as OrderLineRecord[];
    return OrderMapper.toDomain(row, lines);
  }

  async updateAggregate(
    order: OrderAggregate,
    options?: { transaction?: Transaction },
  ) {
    const props = order.toProps();
    await super.update(
      { id: props.id } as any,
      OrderMapper.toPersistence(order) as any,
      options,
    );
    const linesToUpdate = props.lines.filter((line) => line.id);
    if (linesToUpdate.length > 0) {
      await Promise.all(
        linesToUpdate.map((line) =>
          OrderLineRecord.update(
            {
              reservedQty: line.reservedQty,
              backorderedQty: line.backorderedQty,
              fulfilledQty: line.fulfilledQty,
            } as any,
            {
              where: { id: line.id! },
              transaction: options?.transaction,
            } as any,
          ),
        ),
      );
    }
    // The re-read must ride the caller's transaction: outside it, the read
    // would either see stale pre-txn state or block on the row locks.
    return this.findAggregateById(props.id!, options);
  }
}
