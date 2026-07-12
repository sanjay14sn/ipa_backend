import { Injectable, Logger } from "@nestjs/common";
import { OnEvent } from "@nestjs/event-emitter";
import { NotificationService } from "../services/notification.service";
import {
  AgreementKind,
  NotificationRecipientType,
  PaymentType,
} from "@shared/enums/domain.enums";
import { DomainEvent } from "@shared/events/domain-events.enum";
import {
  AgreementDraftReadyEvent,
  AgreementLifecycleEvent,
  CourseInstructorCredentialsIssuedEvent,
  FranchiseApprovedEvent,
  FulfillmentShipmentCreatedEvent,
  InventoryManagementOrderBackorderedEvent,
  InventoryManagementStockBelowReorderPointDetectedEvent,
  OrderCancelledEvent,
  OrderCreatedFreeEvent,
  OrderPaidEvent,
  OrderShippedEvent,
  OutboxEventExhaustedEvent,
  PaymentCapturedEvent,
  ProcurementReplenishmentDraftCreatedEvent,
  ReceivablesAgreementHoldAppliedEvent,
  ReceivablesAgreementHoldClearedEvent,
  ReceivablesItemSettledEvent,
  ReceivablesInstallmentReminderRequestedEvent,
} from "@shared/events/domain-events.classes";
import { PaymentPayerType } from "@shared/enums/domain.enums";
import { NotificationType } from "../../domain/notification-types";

@Injectable()
export class NotificationEventListener {
  private readonly logger = new Logger(NotificationEventListener.name);

  constructor(private readonly notifications: NotificationService) {}

  private async safeSend(
    label: string,
    fn: () => Promise<unknown>,
  ): Promise<void> {
    try {
      await fn();
    } catch (err) {
      this.logger.error(label, err);
    }
  }

  @OnEvent(DomainEvent.FRANCHISE_APPROVED, { async: true, suppressErrors: false })
  async handleFranchiseApproved(event: FranchiseApprovedEvent) {
    await this.safeSend("handleFranchiseApproved", () =>
      this.notifications.sendToAllAdmins({
        type: NotificationType.FRANCHISE_APPROVED,
        title: "Franchise approved",
        body: `Franchise ${event.franchiseId} was approved`,
      }),
    );
  }

  @OnEvent(DomainEvent.AGREEMENT_DRAFT_READY, { async: true, suppressErrors: false })
  async handleAgreementDraftReady(event: AgreementDraftReadyEvent) {
    await this.safeSend("handleAgreementDraftReady", () =>
      this.notifications.send({
        recipientId: event.franchiseeId,
        recipientType: NotificationRecipientType.franchisee,
        type: NotificationType.AGREEMENT_PENDING_SIGNATURE,
        title: "Agreement ready for signature",
        body: `Please review and sign your agreement for ${event.franchiseId}. Payment will be available after signing.`,
        metadata:
          event.agreementId != null
            ? { agreementId: event.agreementId, franchiseId: event.franchiseId }
            : { franchiseId: event.franchiseId },
      }),
    );
  }

  @OnEvent(DomainEvent.PAYMENT_CAPTURED, { async: true, suppressErrors: false })
  async handlePaymentCaptured(event: PaymentCapturedEvent) {
    if (event.paymentType === PaymentType.ORDER_PAYMENT) return;
    if (event.receivableItemId != null) return;
    // CI payments have no franchiseeId — skip franchisee notification
    if (event.payerType === PaymentPayerType.COURSE_INSTRUCTOR) return;
    if (event.franchiseeId == null) return;
    await this.safeSend("handlePaymentCaptured", () =>
      this.notifications.send({
        recipientId: event.franchiseeId,
        recipientType: NotificationRecipientType.franchisee,
        type: NotificationType.PAYMENT_RECEIVED,
        title: "Payment received",
        body: `Your ${event.paymentType} payment was recorded`,
        metadata: { paymentId: event.paymentId, paymentType: event.paymentType },
      }),
    );
  }

  @OnEvent(DomainEvent.RECEIVABLES_ITEM_SETTLED, { async: true, suppressErrors: false })
  async handleReceivableSettled(event: ReceivablesItemSettledEvent) {
    // Franchisee-side paid toast; waives/CI items get catalog-driven handling
    // with the communications consolidation.
    if (event.settlement !== "paid") return;
    if (event.franchiseeId == null) return;
    await this.safeSend("handleReceivableSettled", () =>
      this.notifications.send({
        recipientId: event.franchiseeId,
        recipientType: NotificationRecipientType.franchisee,
        type: NotificationType.RECEIVABLE_ITEM_PAID,
        title: "Installment payment recorded",
        body:
          event.kind === "down-payment"
            ? "Your down payment was recorded successfully."
            : `Your installment ${event.sequenceNumber ?? ""} payment was recorded successfully.`.trim(),
        metadata: {
          agreementId: event.agreementId,
          planId: event.planId,
          receivableItemId: event.receivableItemId,
          paymentId: event.paymentId,
        },
      }),
    );
  }

  @OnEvent(DomainEvent.RECEIVABLES_INSTALLMENT_REMINDER_REQUESTED, {
    async: true,
    suppressErrors: false,
  })
  async handleReceivableReminder(
    event: ReceivablesInstallmentReminderRequestedEvent,
  ) {
    await this.safeSend("handleReceivableReminder", () =>
      this.notifications.send({
        recipientId: event.franchiseeId,
        recipientType: NotificationRecipientType.franchisee,
        type: NotificationType.RECEIVABLE_REMINDER,
        title:
          event.reminderType === "due-today"
            ? "Installment due today"
            : "Installment overdue",
        body:
          event.reminderType === "due-today"
            ? `${event.label} is due today.`
            : `${event.label} is overdue. Please complete the payment to avoid agreement hold.`,
        metadata: {
          agreementId: event.agreementId,
          planId: event.planId,
          receivableItemId: event.receivableItemId,
          dueAt: event.dueAt,
          reminderType: event.reminderType,
        },
      }),
    );
  }

  @OnEvent(DomainEvent.RECEIVABLES_AGREEMENT_HOLD_APPLIED, { async: true, suppressErrors: false })
  async handleReceivableHoldApplied(
    event: ReceivablesAgreementHoldAppliedEvent,
  ) {
    await this.safeSend("handleReceivableHoldApplied", () =>
      this.notifications.send({
        recipientId: event.franchiseeId,
        recipientType: NotificationRecipientType.franchisee,
        type: NotificationType.AGREEMENT_HOLD_APPLIED,
        title: "Agreement access restricted",
        body: event.holdReason,
        metadata: {
          agreementId: event.agreementId,
          planId: event.planId,
          receivableItemId: event.receivableItemId,
          appliedAt: event.appliedAt,
        },
      }),
    );
  }

  @OnEvent(DomainEvent.RECEIVABLES_AGREEMENT_HOLD_CLEARED, { async: true, suppressErrors: false })
  async handleReceivableHoldCleared(
    event: ReceivablesAgreementHoldClearedEvent,
  ) {
    await this.safeSend("handleReceivableHoldCleared", () =>
      this.notifications.send({
        recipientId: event.franchiseeId,
        recipientType: NotificationRecipientType.franchisee,
        type: NotificationType.AGREEMENT_HOLD_CLEARED,
        title: "Agreement access restored",
        body: "Your receivable compliance issue is cleared and operational access has been restored.",
        metadata: {
          agreementId: event.agreementId,
          planId: event.planId,
          clearedAt: event.clearedAt,
        },
      }),
    );
  }

  @OnEvent(DomainEvent.ORDER_PAID, { async: true, suppressErrors: false })
  async handleOrderPaid(event: OrderPaidEvent) {
    await this.safeSend("handleOrderPaid", () =>
      this.notifications.send({
        recipientId: event.franchiseeId,
        recipientType: NotificationRecipientType.franchisee,
        type: NotificationType.ORDER_PAID,
        title: "Order paid",
        body: `Order #${event.orderId} is being processed`,
        metadata: { orderId: event.orderId },
      }),
    );
  }

  @OnEvent(DomainEvent.ORDER_CREATED_FREE, { async: true, suppressErrors: false })
  async handleOrderCreatedFree(event: OrderCreatedFreeEvent) {
    await this.safeSend("handleOrderCreatedFree", () =>
      this.notifications.send({
        recipientId: event.franchiseeId,
        recipientType: NotificationRecipientType.franchisee,
        type: NotificationType.ORDER_CREATED,
        title: "Order created",
        body: `Order #${event.orderId}`,
      }),
    );
  }

  @OnEvent(DomainEvent.ORDER_SHIPPED, { async: true, suppressErrors: false })
  async handleOrderShipped(event: OrderShippedEvent) {
    await this.safeSend("handleOrderShipped", () =>
      this.notifications.send({
        recipientId: event.franchiseeId,
        recipientType: NotificationRecipientType.franchisee,
        type: NotificationType.ORDER_SHIPPED,
        title: "Order shipped",
        body: `Order #${event.orderId} - DC: ${event.dcPdfPath}`,
        metadata: { orderId: event.orderId, dcPdfPath: event.dcPdfPath },
      }),
    );
  }

  @OnEvent(DomainEvent.ORDER_CANCELLED, { async: true, suppressErrors: false })
  async handleOrderCancelled(event: OrderCancelledEvent) {
    await this.safeSend("handleOrderCancelled", () =>
      this.notifications.send({
        recipientId: event.franchiseeId,
        recipientType: NotificationRecipientType.franchisee,
        type: NotificationType.ORDER_CANCELLED,
        title: "Order cancelled",
        body: `Order #${event.orderId} was cancelled`,
      }),
    );
  }

  @OnEvent(DomainEvent.INVENTORY_MANAGEMENT_ORDER_BACKORDERED, {
    async: true,
    suppressErrors: false,
  })
  async handleOrderBackordered(
    event: InventoryManagementOrderBackorderedEvent,
  ) {
    await this.safeSend("handleOrderBackordered", () =>
      this.notifications.send({
        recipientId: event.franchiseeId,
        recipientType: NotificationRecipientType.franchisee,
        type: NotificationType.ORDER_BACKORDERED,
        title: "Order backordered",
        body: `Order #${event.orderId} is waiting for stock before shipment.`,
        metadata: { orderId: event.orderId, franchiseId: event.franchiseId },
      }),
    );
  }

  @OnEvent(
    DomainEvent.INVENTORY_MANAGEMENT_STOCK_BELOW_REORDER_POINT_DETECTED,
    { async: true, suppressErrors: false },
  )
  async handleLowStock(
    event: InventoryManagementStockBelowReorderPointDetectedEvent,
  ) {
    await this.safeSend("handleLowStock", () =>
      this.notifications.sendToAllAdmins({
        type: NotificationType.LOW_STOCK,
        title: "Low stock detected",
        body: `${event.itemName} at ${event.locationCode} has only ${event.availableQty} available against reorder point ${event.reorderPoint}.`,
        metadata: {
          inventoryItemId: event.inventoryItemId,
          itemName: event.itemName,
          locationCode: event.locationCode,
          availableQty: event.availableQty,
          reorderPoint: event.reorderPoint,
        },
      }),
    );
  }

  @OnEvent(DomainEvent.PROCUREMENT_REPLENISHMENT_DRAFT_CREATED, {
    async: true,
    suppressErrors: false,
  })
  async handleReplenishmentDraft(
    event: ProcurementReplenishmentDraftCreatedEvent,
  ) {
    await this.safeSend("handleReplenishmentDraft", () =>
      this.notifications.sendToAllAdmins({
        type: NotificationType.REPLENISHMENT_DRAFT_CREATED,
        title: "Draft purchase order created",
        body: `Draft purchase order #${event.purchaseOrderId} is ready for supplier ${event.supplierName}.`,
        metadata: {
          purchaseOrderId: event.purchaseOrderId,
          supplierId: event.supplierId,
        },
      }),
    );
  }

  @OnEvent(DomainEvent.COURSE_INSTRUCTOR_CREDENTIALS_ISSUED, { async: true, suppressErrors: false })
  async handleCICredentialsIssued(
    event: CourseInstructorCredentialsIssuedEvent,
  ) {
    await this.safeSend("handleCICredentialsIssued", () =>
      this.notifications.sendToAllAdmins({
        type: NotificationType.CI_CREDENTIALS_ISSUED,
        title: "Course instructor credentials issued",
        body: `Credentials issued to CI ${event.instructorCode} (${event.email ?? "no email"})`,
        metadata: {
          instructorId: event.instructorId,
          instructorCode: event.instructorCode,
        },
      }),
    );
  }

  @OnEvent(DomainEvent.AGREEMENT_ISSUED, { async: true, suppressErrors: false })
  async handleAgreementIssued(event: AgreementLifecycleEvent) {
    if (event.kind !== AgreementKind.CI) return; // franchise issuance notifies via DRAFT_READY
    await this.safeSend("handleCIAgreementIssued", () =>
      this.notifications.sendToAllAdmins({
        type: NotificationType.CI_AGREEMENT_ISSUED,
        title: "CI agreement pending signature",
        body: `Agreement #${event.agreementId} issued to CI #${event.courseInstructorId} — awaiting CI signature`,
        metadata: {
          agreementId: event.agreementId,
          instructorId: event.courseInstructorId,
          franchiseId: event.franchiseId,
        },
      }),
    );
  }

  @OnEvent(DomainEvent.AGREEMENT_EXPIRED, { async: true, suppressErrors: false })
  async handleAgreementExpired(event: AgreementLifecycleEvent) {
    if (event.kind === AgreementKind.CI) {
      // Admins for now; the CI recipient lands with the communications
      // consolidation (catalog-driven channels).
      await this.safeSend("handleCiAgreementExpired", () =>
        this.notifications.sendToAllAdmins({
          type: NotificationType.CI_AGREEMENT_EXPIRED,
          metadata: {
            ciAgreementId: event.agreementId,
            courseInstructorId: event.courseInstructorId,
            franchiseId: event.franchiseId,
          },
        }),
      );
      return;
    }
    const metadata = {
      agreementId: event.agreementId,
      franchiseId: event.franchiseId,
      ...(event.programId != null ? { programId: event.programId } : {}),
    };
    // Title/body/href come from the recipient-aware content catalog.
    await this.safeSend("handleAgreementExpired", () =>
      this.notifications.send({
        recipientId: event.franchiseeId,
        recipientType: NotificationRecipientType.franchisee,
        type: NotificationType.AGREEMENT_EXPIRED,
        metadata,
      }),
    );
    await this.safeSend("handleAgreementExpired:admins", () =>
      this.notifications.sendToAllAdmins({
        type: NotificationType.AGREEMENT_EXPIRED,
        metadata,
      }),
    );
  }

  @OnEvent(DomainEvent.OUTBOX_EVENT_EXHAUSTED, {
    async: true,
    suppressErrors: false,
  })
  async handleOutboxEventExhausted(event: OutboxEventExhaustedEvent) {
    await this.safeSend("handleOutboxEventExhausted", () =>
      this.notifications.sendToAllAdmins({
        type: NotificationType.OUTBOX_EVENT_EXHAUSTED,
        title: "Event delivery failed permanently",
        body: `Event ${event.eventName} for aggregate ${event.aggregateId} could not be delivered after repeated retries: ${event.failureReason}`,
        metadata: {
          outboxEventId: event.outboxEventId,
          eventName: event.eventName,
          aggregateId: event.aggregateId,
          failureReason: event.failureReason,
        },
      }),
    );
  }

  @OnEvent(DomainEvent.FULFILLMENT_SHIPMENT_CREATED, { async: true, suppressErrors: false })
  async handleShipmentCreated(event: FulfillmentShipmentCreatedEvent) {
    await this.safeSend("handleShipmentCreated", () =>
      this.notifications.send({
        recipientId: event.franchiseeId,
        recipientType: NotificationRecipientType.franchisee,
        type: NotificationType.SHIPMENT_CREATED,
        title: "Shipment created",
        body: `Shipment #${event.shipmentId} was created for order #${event.orderId}.`,
        metadata: {
          shipmentId: event.shipmentId,
          orderId: event.orderId,
          franchiseId: event.franchiseId,
        },
      }),
    );
  }
}
