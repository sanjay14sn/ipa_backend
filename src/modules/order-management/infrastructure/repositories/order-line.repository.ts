import { Inject, Injectable } from "@nestjs/common";
import { Op, Sequelize, Transaction, literal } from "@sequelize/core";
import { BaseRepository } from "@shared/repository/base.repository";
import {
  OrderAllocationStatus,
  OrderLifecycleStatus,
  OrderPaymentStatus,
} from "@shared/enums/domain.enums";
import { OrderLineRecord } from "../persistence/order-line.model";
import { OrderRecord } from "../persistence/order.model";

@Injectable()
export class OrderLineRepository extends BaseRepository<
  OrderLineRecord,
  number
> {
  constructor(@Inject("SEQUELIZE") s: Sequelize) {
    super(OrderLineRecord, s);
  }

  async findByOrderId(
    orderId: number,
    t?: Transaction,
  ): Promise<OrderLineRecord[]> {
    return this.findAll({
      where: { orderId } as any,
      ...(t ? { transaction: t } : {}),
    } as any);
  }

  async findByOrderIds(orderIds: number[]): Promise<OrderLineRecord[]> {
    if (!orderIds.length) return [];
    return this.findAll({
      where: { orderId: { [Op.in]: orderIds } } as any,
      order: [
        ["orderId", "ASC"],
        ["id", "ASC"],
      ],
    } as any);
  }

  async findByStudentId(studentId: number): Promise<OrderLineRecord[]> {
    return this.findAll({
      where: { studentId } as any,
      order: [["orderId", "ASC"]],
    } as any);
  }

  async findConflictingLines(
    orderIds: number[],
    studentIds: number[],
    inventoryItemIds: number[],
  ): Promise<OrderLineRecord[]> {
    if (!orderIds.length || !studentIds.length) return [];
    const where: Record<string, unknown> = {
      orderId: { [Op.in]: orderIds },
      studentId: { [Op.in]: studentIds },
    };
    if (inventoryItemIds.length > 0) {
      where.inventoryItemId = { [Op.in]: inventoryItemIds };
    }
    return this.findAll({ where } as any);
  }

  /**
   * Material lines on orders whose frozen `invoice_preview.studentGroups` overlap
   * the given students. Used when `order_items.student_id` is null (clubbed unified rows).
   */
  async findConflictingLinesViaInvoiceStudentGroups(
    orderIds: number[],
    studentIds: number[],
    inventoryItemIds: number[],
  ): Promise<OrderLineRecord[]> {
    if (!orderIds.length || !studentIds.length || !inventoryItemIds.length)
      return [];
    const safeStudentIds = [...new Set(studentIds)].filter(
      (id) => Number.isInteger(id) && id > 0,
    );
    if (!safeStudentIds.length) return [];
    const idList = safeStudentIds.join(",");

    return OrderLineRecord.findAll({
      where: {
        orderId: { [Op.in]: orderIds },
        inventoryItemId: { [Op.in]: inventoryItemIds },
      } as any,
      include: [
        {
          association: "order",
          required: true,
          attributes: ["id", "invoicePreview"],
          where: {
            id: { [Op.in]: orderIds },
            invoicePreview: { [Op.ne]: null } as any,
            [Op.and]: [
              literal(
                `EXISTS (
                  SELECT 1
                  FROM jsonb_array_elements(
                    COALESCE("order"."invoicePreview"::jsonb->'studentGroups', '[]'::jsonb)
                  ) AS elem
                  WHERE (elem->>'studentId')::int IN (${idList})
                )`,
              ),
            ],
          } as any,
        },
      ],
      subQuery: false,
    } as any);
  }

  async findActiveBackorderedLinesForInventoryItems(
    inventoryItemIds: number[],
    transaction?: Transaction,
  ): Promise<OrderLineRecord[]> {
    if (!inventoryItemIds.length) return [];
    return this.findAll({
      where: {
        inventoryItemId: { [Op.in]: inventoryItemIds },
        backorderedQty: { [Op.gt]: 0 },
      } as any,
      include: [
        {
          association: "order",
          required: true,
          where: {
            paymentStatus: {
              [Op.in]: [OrderPaymentStatus.PAID, OrderPaymentStatus.FREE],
            },
            status: OrderLifecycleStatus.ACTIVE,
            allocationStatus: OrderAllocationStatus.BACKORDERED,
          } as any,
        },
      ],
      order: [
        [
          { model: OrderRecord, as: "order" },
          "backorderedAt",
          "ASC NULLS LAST",
        ],
        [{ model: OrderRecord, as: "order" }, "id", "ASC"],
        ["id", "ASC"],
      ],
      subQuery: false,
      ...(transaction ? { transaction } : {}),
    } as any);
  }

  async deliverLine(
    id: number,
    fulfilledQty: number,
    newTotalFulfilledQty: number,
    t: Transaction,
  ): Promise<void> {
    await this.update(
      { id } as any,
      { fulfilledQty: newTotalFulfilledQty, reservedQty: 0 } as any,
      { transaction: t },
    );
  }
}
