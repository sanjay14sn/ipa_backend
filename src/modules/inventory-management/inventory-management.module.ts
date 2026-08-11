import { Module } from "@nestjs/common";
import { AcademicCatalogModule } from "@academic-catalog/academic-catalog.module";
import { ContractingReadModule } from "@contracting/contracting-read.module";
import { FranchiseNetworkModule } from "@franchise-network/franchise-network.module";
import { OrderManagementReadModule } from "@order-management/order-management-read.module";
import { PlatformAdminReadModule } from "@platform-admin/platform-admin-read.module";
import { ProcurementReadModule } from "@procurement/procurement-read.module";
import { InventoryManagementAdminAuthController } from "./controllers/admin-auth.controller";
import { InventoryManagementFranchiseeAuthController } from "./controllers/franchisee-auth.controller";
import { InventoryItemRepository } from "./infrastructure/repositories/inventory-item.repository";
import { InventoryBalanceRepository } from "./infrastructure/repositories/inventory-balance.repository";
import { InventoryBootstrapRepository } from "./infrastructure/repositories/inventory-bootstrap.repository";
import { InventoryLevelTemplateRepository } from "./infrastructure/repositories/inventory-level-template.repository";
import { InventoryCITrainingLevelTemplateRepository } from "./infrastructure/repositories/inventory-ci-training-level-template.repository";
import { ProgramKitRepository } from "./infrastructure/repositories/program-kit.repository";
import { FranchiseProgramKitRepository } from "./infrastructure/repositories/franchise-program-kit.repository";
import { FranchiseKitItemRepository } from "./infrastructure/repositories/franchise-kit-item.repository";
import { FranchiseKitSelectionRepository } from "./infrastructure/repositories/franchise-kit-selection.repository";
import { InventoryReservationRepository } from "./infrastructure/repositories/inventory-reservation.repository";
import { StockAdjustmentRepository } from "./infrastructure/repositories/stock-adjustment.repository";
import { StockMovementRepository } from "./infrastructure/repositories/stock-movement.repository";
import { InventoryLocationRepository } from "./infrastructure/repositories/inventory-location.repository";
import { InventoryWarehouseFacade } from "./application/services/inventory-warehouse.facade";
import { CreateInventoryItemService } from "./application/services/create-inventory-item.service";
import { UpdateInventoryItemService } from "./application/services/update-inventory-item.service";
import { AllocatePaidOrderService } from "./application/services/allocate-paid-order.service";
import { ReleaseCancelledOrderService } from "./application/services/release-cancelled-order.service";
import { ApplyProcurementReceiptService } from "./application/services/apply-procurement-receipt.service";
import { ApplyStockAdjustmentService } from "./application/services/apply-stock-adjustment.service";
import { RunStockMonitoringService } from "./application/services/run-stock-monitoring.service";
import { StockMonitoringSchedulerService } from "./application/services/stock-monitoring-scheduler.service";
import { InventoryQueryService } from "./application/services/inventory-query.service";
import { InventoryMovementsQueryService } from "./application/services/inventory-movements-query.service";
import { FranchiseKitService } from "./application/services/franchise-kit.service";
import { InventoryBootstrapService } from "./application/services/inventory-bootstrap.service";
import { OrderPaidListener } from "./application/listeners/order-paid.listener";
import { OrderCancelledListener } from "./application/listeners/order-cancelled.listener";
import { PurchaseReceiptPostedListener } from "./application/listeners/purchase-receipt-posted.listener";
import { FranchiseApprovedListener } from "./application/listeners/franchise-approved.listener";

@Module({
  imports: [
    AcademicCatalogModule,
    FranchiseNetworkModule,
    /** Leaf: CONTRACTING_READER, no module edge. */
    ContractingReadModule,
    /** Leaves: display-ref readers for the movement ledger, no module edges. */
    OrderManagementReadModule,
    ProcurementReadModule,
    PlatformAdminReadModule,
  ],
  controllers: [
    InventoryManagementAdminAuthController,
    InventoryManagementFranchiseeAuthController,
  ],
  providers: [
    InventoryItemRepository,
    InventoryBalanceRepository,
    InventoryBootstrapRepository,
    InventoryLevelTemplateRepository,
    InventoryCITrainingLevelTemplateRepository,
    ProgramKitRepository,
    FranchiseProgramKitRepository,
    FranchiseKitItemRepository,
    FranchiseKitSelectionRepository,
    InventoryReservationRepository,
    StockAdjustmentRepository,
    StockMovementRepository,
    InventoryLocationRepository,
    InventoryWarehouseFacade,
    CreateInventoryItemService,
    UpdateInventoryItemService,
    AllocatePaidOrderService,
    ReleaseCancelledOrderService,
    ApplyProcurementReceiptService,
    ApplyStockAdjustmentService,
    RunStockMonitoringService,
    StockMonitoringSchedulerService,
    InventoryQueryService,
    InventoryMovementsQueryService,
    FranchiseKitService,
    InventoryBootstrapService,
    OrderPaidListener,
    OrderCancelledListener,
    PurchaseReceiptPostedListener,
    FranchiseApprovedListener,
  ],
  exports: [
    InventoryItemRepository,
    InventoryBalanceRepository,
    InventoryReservationRepository,
    InventoryLevelTemplateRepository,
    InventoryCITrainingLevelTemplateRepository,
    ProgramKitRepository,
    FranchiseProgramKitRepository,
    FranchiseKitItemRepository,
    FranchiseKitSelectionRepository,
    RunStockMonitoringService,
    InventoryQueryService,
    FranchiseKitService,
    InventoryWarehouseFacade,
  ],
})
export class InventoryManagementModule {}
