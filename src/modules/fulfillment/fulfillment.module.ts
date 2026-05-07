import { Module } from '@nestjs/common';
import { InventoryManagementModule } from '@inventory-management/inventory-management.module';
import { FulfillmentAdminAuthController } from './controllers/admin-auth.controller';
import { ShipmentRepository } from './infrastructure/repositories/shipment.repository';
import { GenerateDeliveryChallanService } from './application/services/generate-delivery-challan.service';
import { VerifyShipmentService } from './application/services/verify-shipment.service';
import { ShipShipmentService } from './application/services/ship-shipment.service';
import { DeliverShipmentService } from './application/services/deliver-shipment.service';
import { CancelShipmentService } from './application/services/cancel-shipment.service';

@Module({
  imports: [InventoryManagementModule],
  controllers: [FulfillmentAdminAuthController],
  providers: [
    ShipmentRepository,
    GenerateDeliveryChallanService,
    VerifyShipmentService,
    ShipShipmentService,
    DeliverShipmentService,
    CancelShipmentService,
  ],
})
export class FulfillmentModule {}
