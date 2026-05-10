import { Module } from '@nestjs/common';
import { AcademicCatalogModule } from '@academic-catalog/academic-catalog.module';
import { FranchiseNetworkModule } from '@franchise-network/franchise-network.module';
import { OrderManagementFranchiseeAuthController } from './controllers/franchisee-auth.controller';
import { OrderManagementAdminAuthController } from './controllers/admin-auth.controller';
import { OrderRepository } from './infrastructure/repositories/order.repository';
import { CreateOrderService } from './application/services/create-order.service';
import { MarkOrderPaidService } from './application/services/mark-order-paid.service';
import { CancelOrderService } from './application/services/cancel-order.service';
import { ApplyOrderAllocationService } from './application/services/apply-order-allocation.service';
import { ApplyOrderBackorderService } from './application/services/apply-order-backorder.service';
import { ApplyStockReleaseService } from './application/services/apply-stock-release.service';
import { OrderAllocatedListener } from './application/listeners/order-allocated.listener';
import { OrderBackorderedListener } from './application/listeners/order-backordered.listener';
import { StockReleasedListener } from './application/listeners/stock-released.listener';
import { PaymentVerifiedListener } from './application/listeners/payment-verified.listener';
import { ShipmentCancelledListener } from './application/listeners/shipment-cancelled.listener';
import { OrderPricingService } from './application/services/order-pricing.service';
import { OrderQueryService } from './application/services/order-query.service';
import { ApplyShipmentCancellationService } from './application/services/apply-shipment-cancellation.service';

@Module({
  imports: [AcademicCatalogModule, FranchiseNetworkModule],
  controllers: [
    OrderManagementFranchiseeAuthController,
    OrderManagementAdminAuthController,
  ],
  providers: [
    OrderRepository,
    CreateOrderService,
    MarkOrderPaidService,
    CancelOrderService,
    ApplyOrderAllocationService,
    ApplyOrderBackorderService,
    ApplyStockReleaseService,
    OrderPricingService,
    OrderQueryService,
    OrderAllocatedListener,
    OrderBackorderedListener,
    StockReleasedListener,
    PaymentVerifiedListener,
    ApplyShipmentCancellationService,
    ShipmentCancelledListener,
  ],
  exports: [MarkOrderPaidService, OrderQueryService],
})
export class OrderManagementModule {}
