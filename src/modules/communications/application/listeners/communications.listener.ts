import { Injectable, Logger } from "@nestjs/common";
import { OnEvent } from "@nestjs/event-emitter";
import {
  AgreementKind,
  AgreementOrigin,
  PaymentPayerType,
  PaymentType,
} from "@shared/enums/domain.enums";
import { DomainEvent } from "@shared/events/domain-events.enum";
import {
  AgreementDraftReadyEvent,
  AgreementExpiringSoonEvent,
  AgreementLifecycleEvent,
  AgreementSignedEvent,
  CertificateIssuedEvent,
  CertificateRequestedEvent,
  CiTrainingSessionAssignedEvent,
  CourseInstructorCredentialsIssuedEvent,
  CourseInstructorFranchiseLinkEvent,
  CourseInstructorOwnershipTransferredEvent,
  FranchiseActivatedEvent,
  FranchiseApplicationSubmittedEvent,
  FranchiseApprovedEvent,
  FranchiseeCredentialsIssuedEvent,
  FranchiseRejectedEvent,
  FulfillmentShipmentCreatedEvent,
  IdCardRequestedEvent,
  InventoryManagementOrderBackorderedEvent,
  InventoryManagementStockBelowReorderPointDetectedEvent,
  OrderCancelledEvent,
  OrderCreatedFreeEvent,
  OrderPaidEvent,
  OrderPlacedEvent,
  OrderShippedEvent,
  OutboxEventExhaustedEvent,
  PaymentCapturedEvent,
  ProcurementReplenishmentDraftCreatedEvent,
  ReceivablesAgreementHoldAppliedEvent,
  ReceivablesAgreementHoldClearedEvent,
  ReceivablesInstallmentOverdueEvent,
  ReceivablesInstallmentReminderRequestedEvent,
  ReceivablesItemSettledEvent,
  StudentLifecycleExpiringSoonEvent,
  StudentLifecycleInvalidatedEvent,
} from "@shared/events/domain-events.classes";
import { NotificationType } from "../../domain/notification-types";
import { NotificationDispatchService } from "../services/notification-dispatch.service";

/**
 * THE communications listener: every domain-event subscription of this
 * context lives here. Handlers only guard/route (event → notification type)
 * and delegate to {@link NotificationDispatchService}; channels, recipients
 * and content come from the domain notification catalog.
 */
@Injectable()
export class CommunicationsEventListener {
  private readonly log = new Logger(CommunicationsEventListener.name);

  constructor(private readonly dispatcher: NotificationDispatchService) {}

  private async safeDispatch(
    label: string,
    type: NotificationType,
    payload: unknown,
  ): Promise<void> {
    try {
      await this.dispatcher.dispatch(type, payload);
    } catch (err) {
      this.log.error(label, err);
    }
  }

  // ── Franchise lifecycle ────────────────────────────────────────────────

  @OnEvent(DomainEvent.FRANCHISE_APPLICATION_SUBMITTED, { async: true, suppressErrors: false })
  async onApplicationSubmitted(event: FranchiseApplicationSubmittedEvent) {
    await this.safeDispatch(
      "onApplicationSubmitted",
      NotificationType.FRANCHISE_APPLICATION_SUBMITTED,
      event,
    );
  }

  @OnEvent(DomainEvent.FRANCHISE_APPROVED, { async: true, suppressErrors: false })
  async onFranchiseApproved(event: FranchiseApprovedEvent) {
    await this.safeDispatch(
      "onFranchiseApproved",
      NotificationType.FRANCHISE_APPROVED,
      event,
    );
  }

  @OnEvent(DomainEvent.FRANCHISE_REJECTED, { async: true, suppressErrors: false })
  async onFranchiseRejected(event: FranchiseRejectedEvent) {
    await this.safeDispatch(
      "onFranchiseRejected",
      NotificationType.FRANCHISE_REJECTED,
      event,
    );
  }

  @OnEvent(DomainEvent.FRANCHISE_ACTIVATED, { async: true, suppressErrors: false })
  async onFranchiseActivated(event: FranchiseActivatedEvent) {
    await this.safeDispatch(
      "onFranchiseActivated",
      NotificationType.FRANCHISE_ACTIVATED,
      event,
    );
  }

  @OnEvent(DomainEvent.FRANCHISEE_CREDENTIALS_ISSUED, { async: true, suppressErrors: false })
  async onFranchiseeCredentialsIssued(event: FranchiseeCredentialsIssuedEvent) {
    this.log.log(
      `[FRANCHISEE_CREDENTIALS_ISSUED] event received for franchiseeId ${event.franchiseeId}`,
    );
    if (!event.franchiseeEmail?.trim()) {
      this.log.warn(
        "[FRANCHISEE_CREDENTIALS_ISSUED] skipped: no email on event",
      );
      return;
    }
    await this.safeDispatch(
      "onFranchiseeCredentialsIssued",
      NotificationType.FRANCHISEE_CREDENTIALS_ISSUED,
      event,
    );
  }

  @OnEvent(DomainEvent.COURSE_INSTRUCTOR_CREDENTIALS_ISSUED, { async: true, suppressErrors: false })
  async onCourseInstructorCredentialsIssued(
    event: CourseInstructorCredentialsIssuedEvent,
  ) {
    // One dispatch, two channels: in-app row for admins + credential email to the CI.
    await this.safeDispatch(
      "onCourseInstructorCredentialsIssued",
      NotificationType.CI_CREDENTIALS_ISSUED,
      event,
    );
  }

  // Multi-franchise CI membership (attach informs; the AGREEMENT_ISSUED
  // handler below is the actionable "go sign" prompt; detach stays silent).

  @OnEvent(DomainEvent.COURSE_INSTRUCTOR_FRANCHISE_ATTACHED, { async: true, suppressErrors: false })
  async onCourseInstructorFranchiseAttached(
    event: CourseInstructorFranchiseLinkEvent,
  ) {
    await this.safeDispatch(
      "onCourseInstructorFranchiseAttached",
      NotificationType.CI_FRANCHISE_ATTACHED,
      event,
    );
  }

  @OnEvent(DomainEvent.COURSE_INSTRUCTOR_OWNERSHIP_TRANSFERRED, { async: true, suppressErrors: false })
  async onCourseInstructorOwnershipTransferred(
    event: CourseInstructorOwnershipTransferredEvent,
  ) {
    await this.safeDispatch(
      "onCourseInstructorOwnershipTransferred",
      NotificationType.CI_OWNERSHIP_TRANSFERRED,
      event,
    );
  }

  // ── Agreement lifecycle (kind-aware) ───────────────────────────────────

  @OnEvent(DomainEvent.AGREEMENT_DRAFT_READY, { async: true, suppressErrors: false })
  async onAgreementDraftReady(event: AgreementDraftReadyEvent) {
    await this.safeDispatch(
      "onAgreementDraftReady",
      NotificationType.AGREEMENT_PENDING_SIGNATURE,
      event,
    );
  }

  @OnEvent(DomainEvent.AGREEMENT_ISSUED, { async: true, suppressErrors: false })
  async onAgreementIssued(event: AgreementLifecycleEvent) {
    if (event.kind === AgreementKind.CI) {
      await this.safeDispatch(
        "onAgreementIssued",
        NotificationType.CI_AGREEMENT_ISSUED,
        event,
      );
      return;
    }
    // A RENEWAL has no DRAFT_READY step — an admin issues it directly, or the
    // expiry sweep promotes a scheduled one — so without this the franchisee was
    // never told their renewal was waiting. Initial issuance still notifies via
    // DRAFT_READY and must not double up.
    if (event.origin !== AgreementOrigin.RENEWAL) return;
    await this.safeDispatch(
      "onRenewalIssued",
      NotificationType.AGREEMENT_RENEWAL_ISSUED,
      event,
    );
  }

  @OnEvent(DomainEvent.AGREEMENT_SIGNED, { async: true, suppressErrors: false })
  async onAgreementSigned(event: AgreementSignedEvent) {
    // Per-signatory signings stay silent; the completed set is the fact admins care about.
    if (!event.fullySigned) return;
    await this.safeDispatch(
      "onAgreementSigned",
      NotificationType.AGREEMENT_FULLY_SIGNED,
      event,
    );
  }

  @OnEvent(DomainEvent.AGREEMENT_EXPIRED, { async: true, suppressErrors: false })
  async onAgreementExpired(event: AgreementLifecycleEvent) {
    if (event.kind === AgreementKind.CI) {
      await this.safeDispatch(
        "onCiAgreementExpired",
        NotificationType.CI_AGREEMENT_EXPIRED,
        event,
      );
      return;
    }
    await this.safeDispatch(
      "onAgreementExpired",
      NotificationType.AGREEMENT_EXPIRED,
      event,
    );
  }

  @OnEvent(DomainEvent.AGREEMENT_EXPIRING_SOON, {
    async: true,
    suppressErrors: false,
  })
  async onAgreementExpiringSoon(event: AgreementExpiringSoonEvent) {
    if (event.kind === AgreementKind.CI) {
      await this.safeDispatch(
        "onCiAgreementExpiringSoon",
        NotificationType.CI_AGREEMENT_EXPIRING_SOON,
        event,
      );
      return;
    }
    await this.safeDispatch(
      "onAgreementExpiringSoon",
      NotificationType.AGREEMENT_EXPIRING_SOON,
      event,
    );
  }

  // ── Student lifecycle digests ──────────────────────────────────────────

  @OnEvent(DomainEvent.STUDENT_LIFECYCLE_EXPIRING_SOON, {
    async: true,
    suppressErrors: false,
  })
  async onStudentsExpiringSoon(event: StudentLifecycleExpiringSoonEvent) {
    // Defensive: the producer suppresses empty digests, but an empty one would
    // render as "0 students" if it ever got through.
    if (!event.students?.length) return;
    await this.safeDispatch(
      "onStudentsExpiringSoon",
      NotificationType.STUDENTS_EXPIRING_SOON,
      event,
    );
  }

  @OnEvent(DomainEvent.STUDENT_LIFECYCLE_INVALIDATED, {
    async: true,
    suppressErrors: false,
  })
  async onStudentsInvalidated(event: StudentLifecycleInvalidatedEvent) {
    if (!event.students?.length) return;
    await this.safeDispatch(
      "onStudentsInvalidated",
      NotificationType.STUDENTS_INVALIDATED,
      event,
    );
  }

  // ── Payments & receivables ─────────────────────────────────────────────

  @OnEvent(DomainEvent.PAYMENT_CAPTURED, { async: true, suppressErrors: false })
  async onPaymentCaptured(event: PaymentCapturedEvent) {
    // Order payments get their receipt from ORDER_PAID (which carries the
    // order reference); receivable settlements from RECEIVABLE_ITEM_PAID.
    // Notifying here too would double the receipt.
    if (event.paymentType === PaymentType.ORDER_PAYMENT) return;
    if (event.receivableItemId != null) return;
    if (event.payerType === PaymentPayerType.COURSE_INSTRUCTOR) {
      if (event.courseInstructorId == null) return;
    } else if (event.franchiseeId == null) {
      return;
    }
    await this.safeDispatch(
      "onPaymentCaptured",
      NotificationType.PAYMENT_RECEIVED,
      event,
    );
  }

  @OnEvent(DomainEvent.RECEIVABLES_ITEM_SETTLED, { async: true, suppressErrors: false })
  async onReceivableSettled(event: ReceivablesItemSettledEvent) {
    // Franchisee-side paid toast only; waives and CI training-fee items stay silent.
    if (event.settlement !== "paid") return;
    if (event.franchiseeId == null) return;
    await this.safeDispatch(
      "onReceivableSettled",
      NotificationType.RECEIVABLE_ITEM_PAID,
      event,
    );
  }

  @OnEvent(DomainEvent.RECEIVABLES_INSTALLMENT_REMINDER_REQUESTED, {
    async: true,
    suppressErrors: false,
  })
  async onReceivableReminder(
    event: ReceivablesInstallmentReminderRequestedEvent,
  ) {
    await this.safeDispatch(
      "onReceivableReminder",
      NotificationType.RECEIVABLE_REMINDER,
      event,
    );
  }

  @OnEvent(DomainEvent.RECEIVABLES_INSTALLMENT_OVERDUE, { async: true, suppressErrors: false })
  async onInstallmentOverdue(event: ReceivablesInstallmentOverdueEvent) {
    await this.safeDispatch(
      "onInstallmentOverdue",
      NotificationType.INSTALLMENT_OVERDUE,
      event,
    );
  }

  @OnEvent(DomainEvent.RECEIVABLES_AGREEMENT_HOLD_APPLIED, { async: true, suppressErrors: false })
  async onReceivableHoldApplied(event: ReceivablesAgreementHoldAppliedEvent) {
    await this.safeDispatch(
      "onReceivableHoldApplied",
      NotificationType.AGREEMENT_HOLD_APPLIED,
      event,
    );
  }

  @OnEvent(DomainEvent.RECEIVABLES_AGREEMENT_HOLD_CLEARED, { async: true, suppressErrors: false })
  async onReceivableHoldCleared(event: ReceivablesAgreementHoldClearedEvent) {
    await this.safeDispatch(
      "onReceivableHoldCleared",
      NotificationType.AGREEMENT_HOLD_CLEARED,
      event,
    );
  }

  // ── Orders, inventory & fulfillment ────────────────────────────────────

  @OnEvent(DomainEvent.ORDER_PLACED, { async: true, suppressErrors: false })
  async onOrderPlaced(event: OrderPlacedEvent) {
    await this.safeDispatch(
      "onOrderPlaced",
      NotificationType.ORDER_PLACED,
      event,
    );
  }

  @OnEvent(DomainEvent.ORDER_PAID, { async: true, suppressErrors: false })
  async onOrderPaid(event: OrderPaidEvent) {
    await this.safeDispatch("onOrderPaid", NotificationType.ORDER_PAID, event);
  }

  @OnEvent(DomainEvent.ORDER_CREATED_FREE, { async: true, suppressErrors: false })
  async onOrderCreatedFree(event: OrderCreatedFreeEvent) {
    await this.safeDispatch(
      "onOrderCreatedFree",
      NotificationType.ORDER_CREATED,
      event,
    );
  }

  @OnEvent(DomainEvent.ORDER_SHIPPED, { async: true, suppressErrors: false })
  async onOrderShipped(event: OrderShippedEvent) {
    await this.safeDispatch(
      "onOrderShipped",
      NotificationType.ORDER_SHIPPED,
      event,
    );
  }

  @OnEvent(DomainEvent.ORDER_CANCELLED, { async: true, suppressErrors: false })
  async onOrderCancelled(event: OrderCancelledEvent) {
    await this.safeDispatch(
      "onOrderCancelled",
      NotificationType.ORDER_CANCELLED,
      event,
    );
  }

  @OnEvent(DomainEvent.INVENTORY_MANAGEMENT_ORDER_BACKORDERED, {
    async: true,
    suppressErrors: false,
  })
  async onOrderBackordered(event: InventoryManagementOrderBackorderedEvent) {
    await this.safeDispatch(
      "onOrderBackordered",
      NotificationType.ORDER_BACKORDERED,
      event,
    );
  }

  @OnEvent(
    DomainEvent.INVENTORY_MANAGEMENT_STOCK_BELOW_REORDER_POINT_DETECTED,
    { async: true, suppressErrors: false },
  )
  async onLowStock(
    event: InventoryManagementStockBelowReorderPointDetectedEvent,
  ) {
    await this.safeDispatch("onLowStock", NotificationType.LOW_STOCK, event);
  }

  @OnEvent(DomainEvent.PROCUREMENT_REPLENISHMENT_DRAFT_CREATED, {
    async: true,
    suppressErrors: false,
  })
  async onReplenishmentDraft(
    event: ProcurementReplenishmentDraftCreatedEvent,
  ) {
    await this.safeDispatch(
      "onReplenishmentDraft",
      NotificationType.REPLENISHMENT_DRAFT_CREATED,
      event,
    );
  }

  @OnEvent(DomainEvent.FULFILLMENT_SHIPMENT_CREATED, { async: true, suppressErrors: false })
  async onShipmentCreated(event: FulfillmentShipmentCreatedEvent) {
    await this.safeDispatch(
      "onShipmentCreated",
      NotificationType.SHIPMENT_CREATED,
      event,
    );
  }

  // ── Certification & training ───────────────────────────────────────────

  @OnEvent(DomainEvent.CERTIFICATION_CERTIFICATE_REQUESTED, { async: true, suppressErrors: false })
  async onCertificateRequested(event: CertificateRequestedEvent) {
    await this.safeDispatch(
      "onCertificateRequested",
      NotificationType.CERTIFICATE_REQUESTED,
      event,
    );
  }

  @OnEvent(DomainEvent.ID_CARD_REQUESTED, { async: true, suppressErrors: false })
  async onIdCardRequested(event: IdCardRequestedEvent) {
    await this.safeDispatch(
      "onIdCardRequested",
      NotificationType.ID_CARD_REQUESTED,
      event,
    );
  }

  @OnEvent(DomainEvent.CERTIFICATION_CERTIFICATE_ISSUED, { async: true, suppressErrors: false })
  async onCertificateIssued(event: CertificateIssuedEvent) {
    await this.safeDispatch(
      "onCertificateIssued",
      NotificationType.CERTIFICATE_ISSUED,
      event,
    );
  }

  @OnEvent(DomainEvent.CI_TRAINING_SESSION_ASSIGNED, { async: true, suppressErrors: false })
  async onTrainingSessionAssigned(event: CiTrainingSessionAssignedEvent) {
    await this.safeDispatch(
      "onTrainingSessionAssigned",
      NotificationType.TRAINING_SESSION_ASSIGNED,
      event,
    );
  }

  // ── Platform health ────────────────────────────────────────────────────

  @OnEvent(DomainEvent.OUTBOX_EVENT_EXHAUSTED, { async: true, suppressErrors: false })
  async onOutboxEventExhausted(event: OutboxEventExhaustedEvent) {
    await this.safeDispatch(
      "onOutboxEventExhausted",
      NotificationType.OUTBOX_EVENT_EXHAUSTED,
      event,
    );
  }
}
