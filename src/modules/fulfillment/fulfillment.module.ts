import { Module } from '@nestjs/common';
import { FulfillmentAdminAuthController } from './controllers/admin-auth.controller';
import { ShipmentRepository } from './infrastructure/repositories/shipment.repository';
import { GenerateDeliveryChallanService } from './application/services/generate-delivery-challan.service';
import { CreateShipmentService } from './application/services/create-shipment.service';
import { VerifyShipmentService } from './application/services/verify-shipment.service';
import { ShipShipmentService } from './application/services/ship-shipment.service';
import { DeliverShipmentService } from './application/services/deliver-shipment.service';
import { CancelShipmentService } from './application/services/cancel-shipment.service';
import { OrderReadyToShipListener } from './application/listeners/order-ready-to-ship.listener';

@Module({
  controllers: [FulfillmentAdminAuthController],
  providers: [
    ShipmentRepository,
    GenerateDeliveryChallanService,
    CreateShipmentService,
    VerifyShipmentService,
    ShipShipmentService,
    DeliverShipmentService,
    CancelShipmentService,
    OrderReadyToShipListener,
  ],
})
export class FulfillmentModule {}
