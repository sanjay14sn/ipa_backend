import { Injectable } from '@nestjs/common';
import { OnEvent } from '@nestjs/event-emitter';
import { NotificationService } from '../services/notification.service';
import {
  NotificationRecipientType,
  PaymentType,
} from '@shared/enums/domain.enums';
import { DomainEvent } from '@shared/events/domain-events.enum';
import {
  AgreementDraftReadyEvent,
  CIAgreementIssuedEvent,
  CourseInstructorCredentialsIssuedEvent,
  FranchiseApprovedEvent,
  FulfillmentShipmentCreatedEvent,
  InventoryManagementCycleCountVarianceDetectedEvent,
  InventoryManagementOrderBackorderedEvent,
  InventoryManagementStockBelowReorderPointDetectedEvent,
  OrderCancelledEvent,
  OrderCreatedFreeEvent,
  OrderPaidEvent,
  OrderShippedEvent,
  PaymentVerifiedEvent,
  ProcurementReplenishmentDraftCreatedEvent,
  ReceivablesAgreementHoldAppliedEvent,
  ReceivablesAgreementHoldClearedEvent,
  ReceivablesInstallmentPaidEvent,
  ReceivablesInstallmentReminderRequestedEvent,
} from '@shared/events/domain-events.classes';
import { PaymentPayerType } from '@shared/enums/domain.enums';

@Injectable()
export class NotificationEventListener {
  constructor(private readonly notifications: NotificationService) {}

  @OnEvent(DomainEvent.FRANCHISE_APPROVED, { async: true })
  async handleFranchiseApproved(event: FranchiseApprovedEvent) {
    await this.notifications.send({
      recipientId: 1,
      recipientType: NotificationRecipientType.admin,
      type: 'FRANCHISE_APPROVED',
      title: 'Franchise approved',
      body: `Franchise ${event.franchiseId} was approved`,
    });
  }

  @OnEvent(DomainEvent.AGREEMENT_DRAFT_READY, { async: true })
  async handleAgreementDraftReady(event: AgreementDraftReadyEvent) {
    await this.notifications
      .send({
        recipientId: event.franchiseeId,
        recipientType: NotificationRecipientType.franchisee,
        type: 'AGREEMENT_PENDING_SIGNATURE',
        title: 'Agreement ready for signature',
        body: `Please review and sign your agreement for ${event.franchiseId}. Payment will be available after signing.`,
        metadata:
          event.agreementId != null
            ? { agreementId: event.agreementId, franchiseId: event.franchiseId }
            : { franchiseId: event.franchiseId },
      })
      .catch(() => undefined);
  }

  @OnEvent(DomainEvent.PAYMENT_VERIFIED, { async: true })
  async handlePaymentVerified(event: PaymentVerifiedEvent) {
    if (event.paymentType === PaymentType.ORDER_PAYMENT) return;
    if (event.receivableItemId != null) return;
    // CI payments have no franchiseeId — skip franchisee notification
    if (event.payerType === PaymentPayerType.COURSE_INSTRUCTOR) return;
    if (event.franchiseeId == null) return;
    await this.notifications.send({
      recipientId: event.franchiseeId,
      recipientType: NotificationRecipientType.franchisee,
      type: 'PAYMENT_RECEIVED',
      title: 'Payment received',
      body: `Your ${event.paymentType} payment was recorded`,
      metadata: { paymentId: event.paymentId, paymentType: event.paymentType },
    });
  }

  @OnEvent(DomainEvent.RECEIVABLES_INSTALLMENT_PAID, { async: true })
  async handleReceivablePaid(event: ReceivablesInstallmentPaidEvent) {
    await this.notifications.send({
      recipientId: event.franchiseeId,
      recipientType: NotificationRecipientType.franchisee,
      type: 'RECEIVABLE_ITEM_PAID',
      title: 'Installment payment recorded',
      body:
        event.kind === 'down-payment'
          ? 'Your down payment was recorded successfully.'
          : `Your installment ${event.sequenceNumber ?? ''} payment was recorded successfully.`.trim(),
      metadata: {
        agreementId: event.agreementId,
        planId: event.planId,
        receivableItemId: event.receivableItemId,
        paymentId: event.paymentId,
      },
    });
  }

  @OnEvent(DomainEvent.RECEIVABLES_INSTALLMENT_REMINDER_REQUESTED, {
    async: true,
  })
  async handleReceivableReminder(
    event: ReceivablesInstallmentReminderRequestedEvent,
  ) {
    await this.notifications.send({
      recipientId: event.franchiseeId,
      recipientType: NotificationRecipientType.franchisee,
      type: 'RECEIVABLE_REMINDER',
      title:
        event.reminderType === 'due-today'
          ? 'Installment due today'
          : 'Installment overdue',
      body:
        event.reminderType === 'due-today'
          ? `${event.label} is due today.`
          : `${event.label} is overdue. Please complete the payment to avoid agreement hold.`,
      metadata: {
        agreementId: event.agreementId,
        planId: event.planId,
        receivableItemId: event.receivableItemId,
        dueAt: event.dueAt,
        reminderType: event.reminderType,
      },
    });
  }

  @OnEvent(DomainEvent.RECEIVABLES_AGREEMENT_HOLD_APPLIED, { async: true })
  async handleReceivableHoldApplied(
    event: ReceivablesAgreementHoldAppliedEvent,
  ) {
    await this.notifications.send({
      recipientId: event.franchiseeId,
      recipientType: NotificationRecipientType.franchisee,
      type: 'AGREEMENT_HOLD_APPLIED',
      title: 'Agreement access restricted',
      body: event.holdReason,
      metadata: {
        agreementId: event.agreementId,
        planId: event.planId,
        receivableItemId: event.receivableItemId,
        appliedAt: event.appliedAt,
      },
    });
  }

  @OnEvent(DomainEvent.RECEIVABLES_AGREEMENT_HOLD_CLEARED, { async: true })
  async handleReceivableHoldCleared(
    event: ReceivablesAgreementHoldClearedEvent,
  ) {
    await this.notifications.send({
      recipientId: event.franchiseeId,
      recipientType: NotificationRecipientType.franchisee,
      type: 'AGREEMENT_HOLD_CLEARED',
      title: 'Agreement access restored',
      body: 'Your receivable compliance issue is cleared and operational access has been restored.',
      metadata: {
        agreementId: event.agreementId,
        planId: event.planId,
        clearedAt: event.clearedAt,
      },
    });
  }

  @OnEvent(DomainEvent.ORDER_PAID, { async: true })
  async handleOrderPaid(event: OrderPaidEvent) {
    await this.notifications.send({
      recipientId: event.franchiseeId,
      recipientType: NotificationRecipientType.franchisee,
      type: 'ORDER_PLACED',
      title: 'Order paid',
      body: `Order #${event.orderId} is being processed`,
    });
  }

  @OnEvent(DomainEvent.ORDER_CREATED_FREE, { async: true })
  async handleOrderCreatedFree(event: OrderCreatedFreeEvent) {
    await this.notifications.send({
      recipientId: event.franchiseeId,
      recipientType: NotificationRecipientType.franchisee,
      type: 'ORDER_CREATED',
      title: 'Order created',
      body: `Order #${event.orderId}`,
    });
  }

  @OnEvent(DomainEvent.ORDER_SHIPPED, { async: true })
  async handleOrderShipped(event: OrderShippedEvent) {
    await this.notifications.send({
      recipientId: event.franchiseeId,
      recipientType: NotificationRecipientType.franchisee,
      type: 'ORDER_SHIPPED',
      title: 'Order shipped',
      body: `Order #${event.orderId} â€” DC: ${event.dcPdfPath}`,
      metadata: { dcPdfPath: event.dcPdfPath },
    });
  }

  @OnEvent(DomainEvent.ORDER_CANCELLED, { async: true })
  async handleOrderCancelled(event: OrderCancelledEvent) {
    await this.notifications.send({
      recipientId: event.franchiseeId,
      recipientType: NotificationRecipientType.franchisee,
      type: 'ORDER_CANCELLED',
      title: 'Order cancelled',
      body: `Order #${event.orderId} was cancelled`,
    });
  }

  @OnEvent(DomainEvent.INVENTORY_MANAGEMENT_ORDER_BACKORDERED, {
    async: true,
  })
  async handleOrderBackordered(
    event: InventoryManagementOrderBackorderedEvent,
  ) {
    await this.notifications.send({
      recipientId: event.franchiseeId,
      recipientType: NotificationRecipientType.franchisee,
      type: 'ORDER_BACKORDERED',
      title: 'Order backordered',
      body: `Order #${event.orderId} is waiting for stock before shipment.`,
      metadata: { orderId: event.orderId, franchiseId: event.franchiseId },
    });
  }

  @OnEvent(
    DomainEvent.INVENTORY_MANAGEMENT_STOCK_BELOW_REORDER_POINT_DETECTED,
    { async: true },
  )
  async handleLowStock(
    event: InventoryManagementStockBelowReorderPointDetectedEvent,
  ) {
    await this.notifications.send({
      recipientId: 1,
      recipientType: NotificationRecipientType.admin,
      type: 'LOW_STOCK',
      title: 'Low stock detected',
      body: `${event.itemName} at ${event.locationCode} has only ${event.availableQty} available against reorder point ${event.reorderPoint}.`,
      metadata: {
        inventoryItemId: event.inventoryItemId,
        locationCode: event.locationCode,
      },
    });
  }

  @OnEvent(
    DomainEvent.INVENTORY_MANAGEMENT_CYCLE_COUNT_VARIANCE_DETECTED,
    { async: true },
  )
  async handleCycleCountVariance(
    event: InventoryManagementCycleCountVarianceDetectedEvent,
  ) {
    await this.notifications.send({
      recipientId: 1,
      recipientType: NotificationRecipientType.admin,
      type: 'CYCLE_COUNT_VARIANCE',
      title: 'Cycle count variance detected',
      body: `${event.itemName} expected ${event.expectedQty} but counted ${event.countedQty}.`,
      metadata: {
        cycleCountSessionId: event.cycleCountSessionId,
        inventoryItemId: event.inventoryItemId,
      },
    });
  }

  @OnEvent(DomainEvent.PROCUREMENT_REPLENISHMENT_DRAFT_CREATED, {
    async: true,
  })
  async handleReplenishmentDraft(
    event: ProcurementReplenishmentDraftCreatedEvent,
  ) {
    await this.notifications.send({
      recipientId: 1,
      recipientType: NotificationRecipientType.admin,
      type: 'REPLENISHMENT_DRAFT_CREATED',
      title: 'Draft purchase order created',
      body: `Draft purchase order #${event.purchaseOrderId} is ready for supplier ${event.supplierName}.`,
      metadata: {
        purchaseOrderId: event.purchaseOrderId,
        supplierId: event.supplierId,
      },
    });
  }

  @OnEvent(DomainEvent.COURSE_INSTRUCTOR_CREDENTIALS_ISSUED, { async: true })
  async handleCICredentialsIssued(event: CourseInstructorCredentialsIssuedEvent) {
    await this.notifications
      .send({
        recipientId: 1,
        recipientType: NotificationRecipientType.admin,
        type: 'CI_CREDENTIALS_ISSUED',
        title: 'Course instructor credentials issued',
        body: `Credentials issued to CI ${event.instructorCode} (${event.email ?? 'no email'})`,
        metadata: { instructorId: event.instructorId, instructorCode: event.instructorCode },
      })
      .catch(() => undefined);
  }

  @OnEvent(DomainEvent.CI_AGREEMENT_ISSUED, { async: true })
  async handleCIAgreementIssued(event: CIAgreementIssuedEvent) {
    await this.notifications
      .send({
        recipientId: 1,
        recipientType: NotificationRecipientType.admin,
        type: 'CI_AGREEMENT_ISSUED',
        title: 'CI agreement pending signature',
        body: `Agreement #${event.agreementId} issued to CI ${event.instructorCode} — awaiting CI signature`,
        metadata: {
          agreementId: event.agreementId,
          instructorId: event.instructorId,
          franchiseId: event.franchiseId,
        },
      })
      .catch(() => undefined);
  }

  @OnEvent(DomainEvent.FULFILLMENT_SHIPMENT_CREATED, { async: true })
  async handleShipmentCreated(event: FulfillmentShipmentCreatedEvent) {
    await this.notifications.send({
      recipientId: event.franchiseeId,
      recipientType: NotificationRecipientType.franchisee,
      type: 'SHIPMENT_CREATED',
      title: 'Shipment created',
      body: `Shipment #${event.shipmentId} was created for order #${event.orderId}.`,
      metadata: {
        shipmentId: event.shipmentId,
        orderId: event.orderId,
        franchiseId: event.franchiseId,
      },
    });
  }
}
