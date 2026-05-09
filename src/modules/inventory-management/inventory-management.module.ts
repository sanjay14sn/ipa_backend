import { Module } from '@nestjs/common';
import { AcademicCatalogModule } from '@academic-catalog/academic-catalog.module';
import { ContractingModule } from '@contracting/contracting.module';
import { FranchiseNetworkModule } from '@franchise-network/franchise-network.module';
import { InventoryManagementAdminAuthController } from './controllers/admin-auth.controller';
import { InventoryItemRepository } from './infrastructure/repositories/inventory-item.repository';
import { InventoryBalanceRepository } from './infrastructure/repositories/inventory-balance.repository';
import { CreateInventoryItemService } from './application/services/create-inventory-item.service';
import { UpdateInventoryItemService } from './application/services/update-inventory-item.service';
import { AllocatePaidOrderService } from './application/services/allocate-paid-order.service';
import { ReleaseCancelledOrderService } from './application/services/release-cancelled-order.service';
import { ApplyProcurementReceiptService } from './application/services/apply-procurement-receipt.service';
import { RunStockMonitoringService } from './application/services/run-stock-monitoring.service';
import { InventoryCategoryService } from './application/services/inventory-category.service';
import { InventoryQueryService } from './application/services/inventory-query.service';
import { InventoryBootstrapService } from './application/services/inventory-bootstrap.service';
import { OrderPaidListener } from './application/listeners/order-paid.listener';
import { OrderCancelledListener } from './application/listeners/order-cancelled.listener';
import { PurchaseReceiptPostedListener } from './application/listeners/purchase-receipt-posted.listener';
import { FranchiseApprovedListener } from './application/listeners/franchise-approved.listener';

@Module({
  imports: [AcademicCatalogModule, FranchiseNetworkModule, ContractingModule],
  controllers: [InventoryManagementAdminAuthController],
  providers: [
    InventoryItemRepository,
    InventoryBalanceRepository,
    CreateInventoryItemService,
    UpdateInventoryItemService,
    AllocatePaidOrderService,
    ReleaseCancelledOrderService,
    ApplyProcurementReceiptService,
    RunStockMonitoringService,
    InventoryCategoryService,
    InventoryQueryService,
    InventoryBootstrapService,
    OrderPaidListener,
    OrderCancelledListener,
    PurchaseReceiptPostedListener,
    FranchiseApprovedListener,
  ],
  exports: [
    InventoryItemRepository,
    InventoryBalanceRepository,
    RunStockMonitoringService,
    InventoryQueryService,
  ],
})
export class InventoryManagementModule {}
