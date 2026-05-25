import { Inject, Injectable } from "@nestjs/common";
import { Sequelize, Transaction } from "@sequelize/core";
import { BaseRepository } from "@shared/repository/base.repository";
import { InventoryReservation } from "../persistence/inventory-reservation.model";

@Injectable()
export class InventoryReservationRepository extends BaseRepository<
  InventoryReservation,
  number
> {
  constructor(@Inject("SEQUELIZE") s: Sequelize) {
    super(InventoryReservation, s);
  }

  async releaseByOrderId(orderId: number, t: Transaction): Promise<void> {
    await this.update(
      { orderId, releasedAt: null } as any,
      { releasedAt: new Date() } as any,
      { transaction: t },
    );
  }
}
