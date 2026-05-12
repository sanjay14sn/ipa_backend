import { Inject, Injectable } from '@nestjs/common';
import { Op, Sequelize, Transaction } from '@sequelize/core';
import { BaseRepository } from '@shared/repository/base.repository';
import { OrderLineRecord } from '../persistence/order-line.model';

@Injectable()
export class OrderLineRepository extends BaseRepository<OrderLineRecord, number> {
  constructor(@Inject('SEQUELIZE') s: Sequelize) {
    super(OrderLineRecord, s);
  }

  async findByOrderId(orderId: number, t?: Transaction): Promise<OrderLineRecord[]> {
    return this.findAll({
      where: { orderId } as any,
      ...(t ? { transaction: t } : {}),
    } as any);
  }

  async findByOrderIds(orderIds: number[]): Promise<OrderLineRecord[]> {
    if (!orderIds.length) return [];
    return this.findAll({
      where: { orderId: { [Op.in]: orderIds } } as any,
      order: [['orderId', 'ASC'], ['id', 'ASC']],
    } as any);
  }

  async findByStudentId(studentId: number): Promise<OrderLineRecord[]> {
    return this.findAll({
      where: { studentId } as any,
      order: [['orderId', 'ASC']],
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
