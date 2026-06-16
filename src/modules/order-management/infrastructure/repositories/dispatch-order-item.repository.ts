import { Injectable } from "@nestjs/common";
import { Op, Transaction } from "@sequelize/core";
import { DispatchOrderItemRecord } from "../persistence/dispatch-order-item.model";

export type DispatchItemType = "CERTIFICATE" | "ID_CARD";

export interface CreateDispatchOrderItemData {
  orderId: number;
  itemType: DispatchItemType;
  studentId: number;
  studentName: string;
  rollNo: string;
  dateOfBirth: string | null;
  programId: number;
  levelId: number | null;
  progressionId: number | null;
  certificateId?: number | null;
  marksObtained: number | null;
  franchiseId: string;
}

@Injectable()
export class DispatchOrderItemRepository {
  create(data: CreateDispatchOrderItemData): Promise<DispatchOrderItemRecord> {
    return DispatchOrderItemRecord.create(data as any);
  }

  findById(id: number): Promise<DispatchOrderItemRecord | null> {
    return DispatchOrderItemRecord.findOne({ where: { id } as any } as any);
  }

  findByOrderId(orderId: number): Promise<DispatchOrderItemRecord[]> {
    return DispatchOrderItemRecord.findAll({
      where: { orderId } as any,
    } as any);
  }

  findByOrderIds(orderIds: number[]): Promise<DispatchOrderItemRecord[]> {
    if (!orderIds.length) return Promise.resolve([]);
    return DispatchOrderItemRecord.findAll({
      where: { orderId: { [Op.in]: orderIds } } as any,
      order: [["id", "ASC"]],
    } as any);
  }

  async updateOrderId(itemId: number, newOrderId: number): Promise<void> {
    await DispatchOrderItemRecord.update(
      { orderId: newOrderId } as any,
      { where: { id: itemId } as any } as any,
    );
  }

  /** Bulk-insert dispatch line items, optionally inside a transaction. */
  createMany(
    rows: CreateDispatchOrderItemData[],
    txn?: Transaction,
  ): Promise<DispatchOrderItemRecord[]> {
    if (!rows.length) return Promise.resolve([]);
    return DispatchOrderItemRecord.bulkCreate(
      rows as any,
      (txn ? { transaction: txn } : {}) as any,
    );
  }

  /**
   * Delete CERTIFICATE line items for the given progression ids. Used by the
   * dispatch flow as a delete-then-insert idempotency guard so re-dispatching a
   * certificate (e.g. after its order was cancelled) never leaves a stale or
   * duplicate row. ID-card rows have a null progressionId and are never matched.
   */
  async deleteByProgressionIds(
    progressionIds: number[],
    txn?: Transaction,
  ): Promise<number> {
    const ids = [...new Set(progressionIds.filter((id) => Number(id) > 0))];
    if (!ids.length) return 0;
    return DispatchOrderItemRecord.destroy({
      where: {
        itemType: "CERTIFICATE",
        progressionId: { [Op.in]: ids },
      } as any,
      ...(txn ? { transaction: txn } : {}),
    } as any);
  }

  /**
   * Delete CERTIFICATE line items for the given certificate (child-row) ids.
   * The dispatch unit is now the per-cert child row, so this is the
   * delete-then-insert idempotency key for re-dispatch (one progression has many
   * certs, so the old progressionId-keyed guard would over-delete siblings).
   */
  async deleteByCertificateIds(
    certificateIds: number[],
    txn?: Transaction,
  ): Promise<number> {
    const ids = [...new Set(certificateIds.filter((id) => Number(id) > 0))];
    if (!ids.length) return 0;
    return DispatchOrderItemRecord.destroy({
      where: {
        itemType: "CERTIFICATE",
        certificateId: { [Op.in]: ids },
      } as any,
      ...(txn ? { transaction: txn } : {}),
    } as any);
  }
}
