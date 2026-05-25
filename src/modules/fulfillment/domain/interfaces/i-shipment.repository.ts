import { ShipmentAggregate } from "../entities/shipment.aggregate";

export interface IShipmentRepository {
  create(shipment: ShipmentAggregate): Promise<ShipmentAggregate>;
  findById(id: number): Promise<ShipmentAggregate | null>;
  findByOrderId(orderId: number): Promise<ShipmentAggregate | null>;
  update(shipment: ShipmentAggregate): Promise<ShipmentAggregate>;
}
