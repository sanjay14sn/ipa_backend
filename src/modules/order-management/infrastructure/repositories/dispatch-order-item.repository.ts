import { Injectable } from "@nestjs/common";
import { Op } from "@sequelize/core";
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
}
