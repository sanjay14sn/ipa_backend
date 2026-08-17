export enum DomainEvent {
  FRANCHISE_APPLICATION_SUBMITTED = 'franchise.application-submitted',
  FRANCHISE_APPROVED = 'franchise.approved',
  FRANCHISE_ACTIVATED = 'franchise.activated',
  FRANCHISE_REJECTED = 'franchise.rejected',
  FRANCHISEE_CREDENTIALS_ISSUED = 'franchisee.credentials-issued',
  AGREEMENT_ISSUED = 'contracting.agreement-issued',
  PAYMENT_ABANDONED = 'payment.abandoned',
  /**
   * The single capture-truth event (replaces the PAYMENT_VERIFIED /
   * BILLING_PAYMENT_CAPTURED pair — one fact, one name). Consumers filter
   * on paymentType/payerType.
   */
  PAYMENT_CAPTURED = 'billing.payment-captured',
  /** A captured payment was refunded at the gateway (order cancel or orphan compensation). */
  BILLING_PAYMENT_REFUNDED = 'billing.payment-refunded',
  /** A real (non-dispatch) order was created — any payment status. Communications-facing. */
  ORDER_PLACED = 'order.placed',
  /** A gateway payment was claimed by an order. Communications-facing (receipt mail). */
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
  /** A signatory signed (any kind); payload says whether the set is complete. */
  AGREEMENT_SIGNED = 'agreement.signed',
  /** Emitted after onboarding draft agreement is created (and optionally sent for signature). */
  AGREEMENT_DRAFT_READY = 'agreement.draft-ready',
  /** Agreement entered force (payment landed / CI fully signed / renewal / backfill). */
  AGREEMENT_ACTIVATED = 'contracting.agreement-activated',
  /** Admin paused an ACTIVE agreement. */
  AGREEMENT_SUSPENDED = 'contracting.agreement-suspended',
  /** Admin resumed a SUSPENDED agreement. */
  AGREEMENT_REACTIVATED = 'contracting.agreement-reactivated',
  /** Daily expiry job flipped an agreement (any kind) to EXPIRED (one event per row). */
  AGREEMENT_EXPIRED = 'contracting.agreement-expired',
  /**
   * T-minus advance warning from the daily reminder sweep: a live agreement's
   * window lapses inside a reminder threshold (T-30 / T-7). Nothing changed
   * state — one event per agreement per threshold, ever.
   */
  AGREEMENT_EXPIRING_SOON = 'contracting.agreement-expiring-soon',
  /** A successor replaced this agreement; carries the unpaid-items policy. */
  AGREEMENT_SUPERSEDED = 'contracting.agreement-superseded',
  /** Admin voided the agreement; carries the unpaid-items policy. */
  AGREEMENT_VOIDED = 'contracting.agreement-voided',
  COURSE_INSTRUCTOR_APPROVED = 'course-instructor.approved',
  /** Admin attached an additional franchise to a CI (membership row created). */
  COURSE_INSTRUCTOR_FRANCHISE_ATTACHED = 'course-instructor.franchise-attached',
  /** Admin detached a secondary franchise from a CI (membership removed, agreement voided). */
  COURSE_INSTRUCTOR_FRANCHISE_DETACHED = 'course-instructor.franchise-detached',
  /** Handler (owner) franchise changed; old handler fully detached. */
  COURSE_INSTRUCTOR_OWNERSHIP_TRANSFERRED = 'course-instructor.ownership-transferred',
  COURSE_INSTRUCTOR_CREDENTIALS_ISSUED = 'partner-identity.course-instructor-credentials-issued',
  RECEIVABLES_INITIAL_PAYABLE_COLLECTED = 'receivables.initial-payable-collected',
  /** An item settled (paid OR waived) — the single settlement fact for every kind. */
  RECEIVABLES_ITEM_SETTLED = 'receivables.item-settled',
  RECEIVABLES_INSTALLMENT_OVERDUE = 'receivables.installment-overdue',
  RECEIVABLES_AGREEMENT_HOLD_APPLIED = 'receivables.agreement-hold-applied',
  RECEIVABLES_AGREEMENT_HOLD_CLEARED = 'receivables.agreement-hold-cleared',
  RECEIVABLES_INSTALLMENT_REMINDER_REQUESTED = 'receivables.installment-reminder-requested',
  /** A franchisee submitted a certificate request (single or bulk). Communications-facing. */
  CERTIFICATION_CERTIFICATE_REQUESTED = 'certification.certificate-requested',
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
  /** A franchisee requested a student ID card. Communications-facing. */
  ID_CARD_REQUESTED = 'student.id-card-requested',
  ID_CARD_ISSUED = 'student.id-card-issued',
  /**
   * Daily per-franchisee DIGEST: students whose certificate deadline falls
   * inside a reminder threshold (T-30 / T-7). One event per (franchise,
   * threshold) per run carrying EVERY at-risk student — never one per student,
   * because a franchise can hold dozens.
   */
  STUDENT_LIFECYCLE_EXPIRING_SOON = 'student.lifecycle-expiring-soon',
  /**
   * Daily per-franchisee DIGEST of students just deactivated for a missed
   * certificate deadline. One event per franchise per run.
   */
  STUDENT_LIFECYCLE_INVALIDATED = 'student.lifecycle-invalidated',
  /**
   * A durable outbox row hit its retry ceiling and was marked EXHAUSTED.
   * Emitted bare by the relay (never through the outbox it alerts about) so
   * admins hear about permanently undelivered events.
   */
  OUTBOX_EVENT_EXHAUSTED = 'shared-kernel.outbox-event-exhausted',
  /** A CI training row was matched to a concrete future session (assignment flipped to ASSIGNED). */
  CI_TRAINING_SESSION_ASSIGNED = 'ci-training.session-assigned',
}
