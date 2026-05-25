import { Inject, Injectable } from "@nestjs/common";
import { Op, Sequelize } from "@sequelize/core";
import { BaseRepository } from "@shared/repository/base.repository";
import { ShipmentRecord } from "../../../fulfillment/infrastructure/persistence/shipment.model";

@Injectable()
export class ShipmentReadRepository extends BaseRepository<
  ShipmentRecord,
  number
> {
  constructor(@Inject("SEQUELIZE") s: Sequelize) {
    super(ShipmentRecord, s);
  }

  async findByOrderIds(orderIds: number[]): Promise<ShipmentRecord[]> {
    if (!orderIds.length) return [];
    return this.findAll({
      where: { orderId: { [Op.in]: orderIds } } as any,
    } as any);
  }

  async findByOrderId(orderId: number): Promise<ShipmentRecord | null> {
    return this.findOne({ orderId } as any);
  }
}
