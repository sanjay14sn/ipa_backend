import { Module } from "@nestjs/common";
import { InventoryManagementModule } from "@inventory-management/inventory-management.module";
import { InventoryManagementReadModule } from "@inventory-management/inventory-management-read.module";
import { OrderManagementModule } from "@order-management/order-management.module";
import { FranchiseNetworkModule } from "@franchise-network/franchise-network.module";
import { FulfillmentAdminAuthController } from "./controllers/admin-auth.controller";
import { ShipmentRepository } from "./infrastructure/repositories/shipment.repository";
import { ListShipmentsService } from "./application/services/list-shipments.service";
import { GenerateDeliveryChallanService } from "./application/services/generate-delivery-challan.service";
import { VerifyShipmentService } from "./application/services/verify-shipment.service";
import { ShipShipmentService } from "./application/services/ship-shipment.service";
import { DeliverShipmentService } from "./application/services/deliver-shipment.service";
import { CancelShipmentService } from "./application/services/cancel-shipment.service";
import { OrderCancelledListener } from "./application/listeners/order-cancelled.listener";

@Module({
  imports: [
    InventoryManagementModule,
    /** Leaf: STOCK_MOVEMENT_RECORDER, no module edge. */
    InventoryManagementReadModule,
    OrderManagementModule,
    FranchiseNetworkModule,
  ],
  controllers: [FulfillmentAdminAuthController],
  providers: [
    ShipmentRepository,
    ListShipmentsService,
    GenerateDeliveryChallanService,
    VerifyShipmentService,
    ShipShipmentService,
    DeliverShipmentService,
    CancelShipmentService,
    OrderCancelledListener,
  ],
})
export class FulfillmentModule {}
