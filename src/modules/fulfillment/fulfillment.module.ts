import { Module } from '@nestjs/common';
import { InventoryManagementModule } from '@inventory-management/inventory-management.module';
import { FulfillmentAdminAuthController } from './controllers/admin-auth.controller';
import { ShipmentRepository } from './infrastructure/repositories/shipment.repository';
import { CreateShipmentService } from './application/services/create-shipment.service';
import { ListShipmentsService } from './application/services/list-shipments.service';
import { GenerateDeliveryChallanService } from './application/services/generate-delivery-challan.service';
import { VerifyShipmentService } from './application/services/verify-shipment.service';
import { ShipShipmentService } from './application/services/ship-shipment.service';
import { DeliverShipmentService } from './application/services/deliver-shipment.service';
import { CancelShipmentService } from './application/services/cancel-shipment.service';
import { OrderReadyToShipListener } from './application/listeners/order-ready-to-ship.listener';

@Module({
  imports: [InventoryManagementModule],
  controllers: [FulfillmentAdminAuthController],
  providers: [
    ShipmentRepository,
    ListShipmentsService,
    CreateShipmentService,
    GenerateDeliveryChallanService,
    VerifyShipmentService,
    ShipShipmentService,
    DeliverShipmentService,
    CancelShipmentService,
    OrderReadyToShipListener,
  ],
})
export class FulfillmentModule {}
