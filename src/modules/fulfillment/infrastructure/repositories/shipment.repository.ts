import { Inject, Injectable } from "@nestjs/common";
import { Sequelize, Transaction } from "@sequelize/core";
import { BaseRepository } from "@shared/repository/base.repository";
import { ShipmentAggregate } from "../../domain/entities/shipment.aggregate";
import { ShipmentMapper } from "../mappers/shipment.mapper";
import { ShipmentRecord } from "../persistence/shipment.model";

@Injectable()
export class ShipmentRepository extends BaseRepository<ShipmentRecord, number> {
  constructor(@Inject("SEQUELIZE") sequelize: Sequelize) {
    super(ShipmentRecord, sequelize);
  }

  async createAggregate(
    shipment: ShipmentAggregate,
    options?: { transaction?: Transaction },
  ) {
    const row = await super.create(
      ShipmentMapper.toPersistence(shipment) as any,
      options,
    );
    return ShipmentMapper.toDomain(row);
  }

  async findAggregateById(id: number) {
    const row = await super.findById(id);
    return row ? ShipmentMapper.toDomain(row) : null;
  }

  async findAggregateByIdForUpdate(id: number, t: Transaction) {
    const row = await super.findById(id, {
      lock: Transaction.LOCK.UPDATE,
      transaction: t,
    });
    return row ? ShipmentMapper.toDomain(row) : null;
  }

  async findAggregateByOrderId(orderId: number) {
    const row = await super.findOne({ orderId } as any);
    return row ? ShipmentMapper.toDomain(row) : null;
  }

  async findAggregateByOrderIdForUpdate(orderId: number, t: Transaction) {
    const row = await super.findOne({ orderId } as any, {
      lock: Transaction.LOCK.UPDATE,
      transaction: t,
    });
    return row ? ShipmentMapper.toDomain(row) : null;
  }

  async findFiltered(params: {
    franchiseId?: string;
    status?: string;
  }): Promise<ShipmentRecord[]> {
    const where: Record<string, unknown> = {};
    if (params.franchiseId) where.franchiseId = params.franchiseId;
    if (params.status && params.status !== "all") where.status = params.status;
    return this.findAll({
      where: where as any,
      order: [["createdAt", "DESC"]],
    } as any);
  }

  async updateAggregate(
    shipment: ShipmentAggregate,
    options?: { transaction?: Transaction },
  ) {
    const props = shipment.toProps();
    await super.update(
      { id: props.id } as any,
      ShipmentMapper.toPersistence(shipment) as any,
      options,
    );
    const updated = await super.findById(props.id!, options);
    return ShipmentMapper.toDomain(updated!);
  }
}
