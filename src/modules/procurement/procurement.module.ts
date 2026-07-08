import { Module } from "@nestjs/common";
import { InventoryManagementModule } from "@inventory-management/inventory-management.module";
import { ProcurementAdminAuthController } from "./controllers/admin-auth.controller";
import { SupplierRepository } from "./infrastructure/repositories/supplier.repository";
import { PurchaseOrderRepository } from "./infrastructure/repositories/purchase-order.repository";
import { ProcurementReadRepository } from "./infrastructure/repositories/procurement-read.repository";
import { ProcurementBootstrapRepository } from "./infrastructure/repositories/procurement-bootstrap.repository";
import { InventoryReadGateway } from "./infrastructure/gateways/inventory-read.gateway";
import { CreateSupplierService } from "./application/services/create-supplier.service";
import { CreatePurchaseOrderService } from "./application/services/create-purchase-order.service";
import { ManageSupplierItemTermsService } from "./application/services/manage-supplier-item-terms.service";
import { PostPurchaseReceiptService } from "./application/services/post-purchase-receipt.service";
import { ConfirmPurchaseOrderService } from "./application/services/confirm-purchase-order.service";
import { CancelPurchaseOrderService } from "./application/services/cancel-purchase-order.service";
import { CreateReplenishmentDraftService } from "./application/services/create-replenishment-draft.service";
import { StockBelowReorderPointDetectedListener } from "./application/listeners/stock-below-reorder-point-detected.listener";
import { ProcurementQueryService } from "./application/services/procurement-query.service";
import { ProcurementBootstrapService } from "./application/services/procurement-bootstrap.service";
import { SUPPLIER_REPOSITORY } from "./domain/interfaces/i-supplier.repository";
import { PURCHASE_ORDER_REPOSITORY } from "./domain/interfaces/i-purchase-order.repository";
import { INVENTORY_ITEM_READ_FACADE } from "./domain/interfaces/i-inventory-item-read-facade";
import { INVENTORY_REPLENISHMENT_READ_FACADE } from "./domain/interfaces/i-inventory-replenishment-read-facade";

@Module({
  imports: [InventoryManagementModule],
  controllers: [ProcurementAdminAuthController],
  providers: [
    SupplierRepository,
    PurchaseOrderRepository,
    ProcurementReadRepository,
    ProcurementBootstrapRepository,
    InventoryReadGateway,
    { provide: SUPPLIER_REPOSITORY, useExisting: SupplierRepository },
    {
      provide: PURCHASE_ORDER_REPOSITORY,
      useExisting: PurchaseOrderRepository,
    },
    { provide: INVENTORY_ITEM_READ_FACADE, useExisting: InventoryReadGateway },
    {
      provide: INVENTORY_REPLENISHMENT_READ_FACADE,
      useExisting: InventoryReadGateway,
    },
    CreateSupplierService,
    CreatePurchaseOrderService,
    ManageSupplierItemTermsService,
    PostPurchaseReceiptService,
    ConfirmPurchaseOrderService,
    CancelPurchaseOrderService,
    CreateReplenishmentDraftService,
    ProcurementQueryService,
    ProcurementBootstrapService,
    StockBelowReorderPointDetectedListener,
  ],
  exports: [CreateReplenishmentDraftService, ProcurementQueryService],
})
export class ProcurementModule {}
