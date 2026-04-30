import { Inject, Injectable } from '@nestjs/common';
import { Sequelize } from '@sequelize/core';
import { BaseRepository } from '@shared/repository/base.repository';
import { ShipmentAggregate } from '../../domain/entities/shipment.aggregate';
import { ShipmentMapper } from '../mappers/shipment.mapper';
import { ShipmentRecord } from '../persistence/shipment.model';

@Injectable()
export class ShipmentRepository extends BaseRepository<ShipmentRecord, number> {
  constructor(@Inject('SEQUELIZE') sequelize: Sequelize) {
    super(ShipmentRecord, sequelize);
  }

  async createAggregate(shipment: ShipmentAggregate) {
    const row = await super.create(ShipmentMapper.toPersistence(shipment) as any);
    return ShipmentMapper.toDomain(row);
  }

  async findAggregateById(id: number) {
    const row = await super.findById(id);
    return row ? ShipmentMapper.toDomain(row) : null;
  }

  async findAggregateByOrderId(orderId: number) {
    const row = await super.findOne({ orderId } as any);
    return row ? ShipmentMapper.toDomain(row) : null;
  }

  async updateAggregate(shipment: ShipmentAggregate) {
    const props = shipment.toProps();
    await super.update({ id: props.id } as any, ShipmentMapper.toPersistence(shipment) as any);
    const updated = await super.findById(props.id!);
    return ShipmentMapper.toDomain(updated!);
  }
}
