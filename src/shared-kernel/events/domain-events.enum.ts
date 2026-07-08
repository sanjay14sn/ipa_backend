export enum DomainEvent {
  FRANCHISE_APPLICATION_SUBMITTED = 'franchise.application-submitted',
  FRANCHISE_APPROVED = 'franchise.approved',
  FRANCHISE_ACTIVATED = 'franchise.activated',
  FRANCHISE_REJECTED = 'franchise.rejected',
  FRANCHISEE_CREDENTIALS_ISSUED = 'franchisee.credentials-issued',
  AGREEMENT_ISSUED = 'contracting.agreement-issued',
  PAYMENT_VERIFIED = 'payment.verified',
  PAYMENT_ABANDONED = 'payment.abandoned',
  BILLING_PAYMENT_CAPTURED = 'billing.payment-captured',
  /** A captured payment was refunded at the gateway (order cancel or orphan compensation). */
  BILLING_PAYMENT_REFUNDED = 'billing.payment-refunded',
  ORDER_PAID = 'order.paid',
  ORDER_CANCELLED = 'order.cancelled',
  ORDER_SHIPPED = 'order.shipped',
  ORDER_CREATED_FREE = 'order.created-free',
  /** Course instructor requests a zero-amount CI materials order after training fee payment. */
  CI_MATERIALS_ORDER_NEEDED = 'course-instructor.materials-order-needed',
  SUPPLIER_ORDER_RECEIVED = 'supplier-order.received',
  ORDER_MANAGEMENT_ORDER_PAID = 'order-management.order-paid',
  ORDER_MANAGEMENT_ORDER_CANCELLED = 'order-management.order-cancelled',
  ORDER_MANAGEMENT_ORDER_READY_TO_SHIP = 'order-management.order-ready-to-ship',
  INVENTORY_MANAGEMENT_ORDER_ALLOCATED = 'inventory-management.order-allocated',
  INVENTORY_MANAGEMENT_ORDER_BACKORDERED = 'inventory-management.order-backordered',
  INVENTORY_MANAGEMENT_STOCK_RELEASED = 'inventory-management.stock-released',
  INVENTORY_MANAGEMENT_STOCK_RECEIVED = 'inventory-management.stock-received',
  INVENTORY_MANAGEMENT_STOCK_ADJUSTED = 'inventory-management.stock-adjusted',
  INVENTORY_MANAGEMENT_STOCK_BELOW_REORDER_POINT_DETECTED = 'inventory-management.stock-below-reorder-point-detected',
PROCUREMENT_PURCHASE_RECEIPT_POSTED = 'procurement.purchase-receipt-posted',
  PROCUREMENT_REPLENISHMENT_DRAFT_CREATED = 'procurement.replenishment-draft-created',
  FULFILLMENT_SHIPMENT_CREATED = 'fulfillment.shipment-created',
  FULFILLMENT_SHIPMENT_CANCELLED = 'fulfillment.shipment-cancelled',
  AGREEMENT_SIGNED = 'agreement.signed',
  /** Emitted after onboarding draft agreement is created (and optionally sent for signature). */
  AGREEMENT_DRAFT_READY = 'agreement.draft-ready',
  /** Daily expiry job flipped a franchise/program agreement to Expired (one event per row). */
  AGREEMENT_EXPIRED = 'contracting.agreement-expired',
  /** Daily expiry job flipped a CI agreement to Expired (one event per row). */
  CI_AGREEMENT_EXPIRED = 'contracting.ci-agreement-expired',
  COURSE_INSTRUCTOR_APPROVED = 'course-instructor.approved',
  COURSE_INSTRUCTOR_CREDENTIALS_ISSUED = 'partner-identity.course-instructor-credentials-issued',
  CI_AGREEMENT_ISSUED = 'contracting.ci-agreement-issued',
  /** CI + franchisee have signed the `ci_agreements` row; course-instructor BC may react. */
  CI_AGREEMENT_FULLY_SIGNED = 'contracting.ci-agreement-fully-signed',
  RECEIVABLES_INITIAL_PAYABLE_COLLECTED = 'receivables.initial-payable-collected',
  RECEIVABLES_INSTALLMENT_PAID = 'receivables.installment-paid',
  RECEIVABLES_INSTALLMENT_OVERDUE = 'receivables.installment-overdue',
  RECEIVABLES_AGREEMENT_HOLD_APPLIED = 'receivables.agreement-hold-applied',
  RECEIVABLES_AGREEMENT_HOLD_CLEARED = 'receivables.agreement-hold-cleared',
  RECEIVABLES_INSTALLMENT_REMINDER_REQUESTED = 'receivables.installment-reminder-requested',
  RECEIVABLES_ITEM_WAIVED = 'receivables.item-waived',
  CERTIFICATION_CERTIFICATE_ISSUED = 'certification.certificate-issued',
  /**
   * Fired when an admin confirms bulk-dispatch of issued certificates and the
   * SLP row(s) flip to `certificateDispatchStatus = 'DISPATCHED'`. One event
   * per progression (per-aggregate granularity). No listeners yet — contract
   * for future consumers (notifications, audit log).
   */
  CERTIFICATION_CERTIFICATE_DISPATCHED = 'certification.certificate-dispatched',
  /**
   * Fired when a previously DISPATCHED certificate is reverted to
   * NOT_DISPATCHED because its dispatch order was cancelled. One event per
   * progression. No listeners yet — contract for future mail-on-revert or
   * audit-log consumers.
   */
  CERTIFICATION_CERTIFICATE_DISPATCH_REVERTED = 'certification.certificate-dispatch-reverted',
  ID_CARD_ISSUED = 'student.id-card-issued',
  PROGRAM_REQUEST_ACTIVATED = 'franchise-network.program-request-activated',
  /**
   * A durable outbox row hit its retry ceiling and was marked EXHAUSTED.
   * Emitted bare by the relay (never through the outbox it alerts about) so
   * admins hear about permanently undelivered events.
   */
  OUTBOX_EVENT_EXHAUSTED = 'shared-kernel.outbox-event-exhausted',
}
