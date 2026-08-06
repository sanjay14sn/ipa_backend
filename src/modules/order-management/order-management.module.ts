import { Module, forwardRef } from "@nestjs/common";
import { ContractingReadModule } from "@contracting/contracting-read.module";
import { AcademicCatalogModule } from "@academic-catalog/academic-catalog.module";
import { FranchiseNetworkModule } from "@franchise-network/franchise-network.module";
import { InventoryManagementModule } from "@inventory-management/inventory-management.module";
import { StudentsModule } from "@students/students.module";
import { BillingModule } from "@billing/billing.module";
import { ContractingModule } from "@contracting/contracting.module";
import { CourseInstructorModule } from "@course-instructor/course-instructor.module";
import { CourseInstructorReadModule } from "@course-instructor/course-instructor-read.module";
import { CITrainingModule } from "@ci-training/ci-training.module";
import { OrderManagementSharedController } from "./controllers/shared.controller";
import { OrderManagementFranchiseeAuthController } from "./controllers/franchisee-auth.controller";
import { OrderManagementAdminAuthController } from "./controllers/admin-auth.controller";
import { OrderRepository } from "./infrastructure/repositories/order.repository";
import { OrderLineRepository } from "./infrastructure/repositories/order-line.repository";
import { ShipmentReadRepository } from "./infrastructure/repositories/shipment-read.repository";
import { CreateOrderService } from "./application/services/create-order.service";
import { MarkOrderPaidService } from "./application/services/mark-order-paid.service";
import { CancelOrderService } from "./application/services/cancel-order.service";
import { ApplyOrderAllocationService } from "./application/services/apply-order-allocation.service";
import { ApplyOrderBackorderService } from "./application/services/apply-order-backorder.service";
import { ApplyStockReleaseService } from "./application/services/apply-stock-release.service";
import { ReplenishBackordersAfterStockReceivedService } from "./application/services/replenish-backorders-after-stock-received.service";
import { RefreshOrderAllocationService } from "./application/services/refresh-order-allocation.service";
import { OrderAllocatedListener } from "./application/listeners/order-allocated.listener";
import { OrderBackorderedListener } from "./application/listeners/order-backordered.listener";
import { StockReleasedListener } from "./application/listeners/stock-released.listener";
import { StockReceivedReplenishListener } from "./application/listeners/stock-received-replenish.listener";
import { StockAdjustedReplenishListener } from "./application/listeners/stock-adjusted-replenish.listener";
import { PaymentCapturedListener } from "./application/listeners/payment-captured.listener";
import { ShipmentCancelledListener } from "./application/listeners/shipment-cancelled.listener";
import { OrderPricingService } from "./application/services/order-pricing.service";
import { OrderQueryService } from "./application/services/order-query.service";
import { ApplyShipmentCancellationService } from "./application/services/apply-shipment-cancellation.service";
import { DispatchOrderItemRepository } from "./infrastructure/repositories/dispatch-order-item.repository";
import { CreateDispatchOrderService } from "./application/services/create-dispatch-order.service";
import { AttachDispatchItemToOrderService } from "./application/services/attach-dispatch-item-to-order.service";
// CertificateDispatchListener was removed: it auto-created dispatch_order_items
// on every CERTIFICATION_CERTIFICATE_ISSUED, with no idempotency guard, which
// caused duplicate dispatch rows when admins re-approved. Certificate dispatch
// is now an explicit two-step admin action in CertificateDispatchService
// (preview merged PDF → confirm with chosen order). That flow writes the
// CERTIFICATE dispatch_order_items rows itself (delete-then-insert keyed on
// progressionId — the idempotency guard the old listener lacked), so the order
// read paths see dispatched certs. ID-card dispatch is unchanged.
import { IdCardDispatchListener } from "./application/listeners/id-card-dispatch.listener";
import { ClearStudentMaterialsOnCancelService } from "./application/services/clear-student-materials-on-cancel.service";
import { OrderCancelledStudentMaterialsListener } from "./application/listeners/order-cancelled-student-materials.listener";
import { CompleteOrphanOrderPaymentService } from "./application/services/complete-orphan-order-payment.service";
import { OrphanOrderPaymentReconcilerService } from "./application/services/orphan-order-payment-reconciler.service";
import { PaymentRefundedListener } from "./application/listeners/payment-refunded.listener";
import { MarkOrderRefundedService } from "./application/services/mark-order-refunded.service";
import { RefundOrderPaymentService } from "./application/services/refund-order-payment.service";

@Module({
  imports: [
    AcademicCatalogModule,
    FranchiseNetworkModule,
    InventoryManagementModule,
    StudentsModule,
    forwardRef(() => BillingModule),
    /** Leaf: CONTRACTING_READER, no module edge. */
    ContractingReadModule,
    forwardRef(() => ContractingModule),
    forwardRef(() => CourseInstructorModule),
    // Leaf: supplies COURSE_INSTRUCTOR_READER without a module edge.
    CourseInstructorReadModule,
    forwardRef(() => CITrainingModule),
  ],
  controllers: [
    OrderManagementSharedController,
    OrderManagementFranchiseeAuthController,
    OrderManagementAdminAuthController,
  ],
  providers: [
    OrderRepository,
    OrderLineRepository,
    ShipmentReadRepository,
    DispatchOrderItemRepository,
    CreateOrderService,
    CreateDispatchOrderService,
    AttachDispatchItemToOrderService,
    MarkOrderPaidService,
    CancelOrderService,
    ApplyOrderAllocationService,
    ApplyOrderBackorderService,
    ApplyStockReleaseService,
    ReplenishBackordersAfterStockReceivedService,
    RefreshOrderAllocationService,
    OrderPricingService,
    OrderQueryService,
    OrderAllocatedListener,
    OrderBackorderedListener,
    StockReleasedListener,
    StockReceivedReplenishListener,
    StockAdjustedReplenishListener,
    PaymentCapturedListener,
    ApplyShipmentCancellationService,
    ShipmentCancelledListener,
    IdCardDispatchListener,
    ClearStudentMaterialsOnCancelService,
    OrderCancelledStudentMaterialsListener,
    CompleteOrphanOrderPaymentService,
    OrphanOrderPaymentReconcilerService,
    PaymentRefundedListener,
    MarkOrderRefundedService,
    RefundOrderPaymentService,
  ],
  exports: [
    MarkOrderPaidService,
    OrderQueryService,
    OrderRepository,
    OrderLineRepository,
    CreateDispatchOrderService,
    AttachDispatchItemToOrderService,
    DispatchOrderItemRepository,
    // Re-exported so CertificationModule's CertificateDispatchService can
    // assert target-order shipment state before attaching certs.
    ShipmentReadRepository,
    // Exported so the fulfillment cancel endpoint can delegate to the
    // refund-capable order cancel (F25) instead of the refundless shipment path.
    CancelOrderService,
  ],
})
export class OrderManagementModule {}
