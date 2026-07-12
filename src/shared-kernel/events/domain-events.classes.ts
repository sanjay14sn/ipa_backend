/** Immutable domain event payloads (context listeners subscribe by name). */

import {
  AgreementKind,
  AgreementOrigin,
  AgreementSignatoryRole,
  PaymentPayerType,
  PaymentType,
  UnpaidItemsPolicy,
} from '../enums/domain.enums';

/** Line items for inventory adjustments (order-management supplies these on paid/cancelled). */
export type OrderInventoryLine = { inventoryId: number; qty: number };
export type OrderAllocationLine = {
  orderItemId: number;
  inventoryItemId: number;
  orderedQty: number;
  reservedQty: number;
  backorderedQty: number;
};
export type ProcurementReceiptLine = {
  inventoryItemId: number;
  receivedQty: number;
  rejectedQty: number;
  unitCost: number;
};

export class FranchiseApplicationSubmittedEvent {
  constructor(
    readonly franchiseId: string,
    readonly franchiseeId: number,
    readonly franchiseeName: string,
    readonly franchiseeEmail: string,
    readonly programIds: number[],
  ) {}
}

export class FranchiseApprovedEvent {
  constructor(
    readonly franchiseId: string,
    readonly programId: number,
    readonly tenure: number,
    readonly franchiseeId: number,
    readonly approvedBy: number,
    readonly franchiseName: string,
    readonly franchiseeEmail: string,
    readonly franchiseeName: string,
    readonly draftId: number | null = null,
  ) {}
}

export class FranchiseActivatedEvent {
  constructor(
    readonly franchiseId: string,
    readonly franchiseeId: number,
    readonly franchiseeName: string,
    readonly franchiseeEmail: string,
    readonly franchiseName: string,
  ) {}
}

export class FranchiseRejectedEvent {
  constructor(
    readonly franchiseId: string,
    readonly franchiseeId: number,
    readonly franchiseeName: string,
    readonly franchiseeEmail: string,
    readonly rejectionReason: string,
  ) {}
}

export class FranchiseeCredentialsIssuedEvent {
  constructor(
    readonly franchiseId: string,
    readonly franchiseeId: number,
    readonly franchiseeName: string,
    readonly franchiseeEmail: string,
    readonly plainPassword: string,
    readonly mustChangePassword: boolean,
  ) {}
}

/** After franchise approval: draft agreement exists; notify franchisee to sign. */
export class AgreementDraftReadyEvent {
  constructor(
    readonly franchiseId: string,
    readonly franchiseeId: number,
    readonly agreementId: number | null,
  ) {}
}

/**
 * Unified lifecycle payload for every agreement kind (FRANCHISE/PROGRAM/CI) —
 * serves AGREEMENT_ISSUED / ACTIVATED / SUSPENDED / REACTIVATED / EXPIRED /
 * SUPERSEDED / VOIDED. Field superset: renewal emissions carry supersedesId +
 * unpaidItemsPolicy; SUPERSEDED carries successorAgreementId; admin-setup
 * backfill issuance carries backfill=true (receivables skips auto-plan).
 */
export class AgreementLifecycleEvent {
  constructor(
    readonly agreementId: number,
    readonly kind: AgreementKind,
    readonly origin: AgreementOrigin,
    readonly franchiseId: string,
    readonly franchiseeId: number,
    readonly programId: number | null,
    readonly courseInstructorId: number | null,
    readonly supersedesId?: number | null,
    readonly successorAgreementId?: number | null,
    readonly unpaidItemsPolicy?: UnpaidItemsPolicy | null,
    readonly cancelReason?: string | null,
    readonly reason?: string | null,
    readonly backfill?: boolean,
  ) {}
}

export class AgreementSignedEvent {
  constructor(
    readonly agreementId: number,
    readonly kind: AgreementKind,
    readonly franchiseId: string,
    readonly franchiseeId: number,
    readonly programId: number | null,
    readonly courseInstructorId: number | null,
    readonly signatoryRole: AgreementSignatoryRole,
    readonly fullySigned: boolean,
    readonly expiresAt: Date | null,
    readonly tenure: number | null,
  ) {}
}

/** One training-fee row of a CI agreement's terms.trainingPlan. */
export type CiTrainingPlanRowInput = {
  order?: number;
  label?: string | null;
  levelFrom: number;
  levelTo: number;
  fee: number;
};

export class CourseInstructorApprovedEvent {
  constructor(
    readonly instructorId: number,
    readonly instructorCode: string,
    readonly name: string,
    readonly email: string | null,
    readonly franchiseId: string,
    readonly franchiseeId: number,
    readonly programId: number,
    readonly tenure: number,
    /** Training-fee plan captured at approval; snapshotted into terms.trainingPlan at issuance. */
    readonly trainingPlan?: CiTrainingPlanRowInput[] | null,
  ) {}
}

export class CourseInstructorCredentialsIssuedEvent {
  constructor(
    readonly instructorId: number,
    readonly instructorCode: string,
    readonly email: string | null,
    readonly plainPassword: string,
    readonly mustChangePassword: boolean,
  ) {}
}

/** The single capture-truth payload (webhook / client verify / reconciler). */
export class PaymentCapturedEvent {
  constructor(
    readonly paymentId: number,
    readonly franchiseeId: number | null,
    readonly paymentType: PaymentType,
    readonly orderId?: number | null,
    readonly franchiseId?: string | null,
    readonly payrollId?: number | null,
    /** Set when fee payment was initiated via agreement (acquirerData.agreementId). */
    readonly agreementId?: number | null,
    readonly receivableItemId?: number | null,
    readonly paidAt?: Date | null,
    readonly payerType?: PaymentPayerType | null,
    readonly courseInstructorId?: number | null,
  ) {}
}

/**
 * Emitted when a payment was abandoned/cancelled/failed at the gateway before capture.
 * Downstream contexts (CI training, orders) react to release/cancel any pending aggregate.
 */
export class PaymentAbandonedEvent {
  constructor(
    readonly paymentId: number,
    readonly paymentType: PaymentType,
    readonly franchiseeId: number | null,
    readonly courseInstructorId: number | null,
    readonly orderId: number | null,
    readonly note: string,
    readonly payerType: PaymentPayerType | null,
  ) {}
}

/**
 * A captured payment was refunded at the gateway (order refund, cancel-with-refund
 * or orphan-payment compensation). `orderId` is null for orphan refunds where no
 * order was ever created. `amount` is in paise; null when the gateway response
 * didn't report it (e.g. webhook-confirmed refunds).
 */
export class BillingPaymentRefundedEvent {
  constructor(
    readonly paymentId: number,
    readonly orderId: number | null,
    readonly refundId: string,
    readonly amount: number | null,
  ) {}
}

export class ReceivablesInitialPayableCollectedEvent {
  constructor(
    readonly planId: number,
    readonly agreementId: number,
    readonly franchiseId: string,
    readonly franchiseeId: number,
    readonly receivableItemId: number,
    /** null when the initial payable was settled by waiver rather than payment */
    readonly paymentId: number | null,
    readonly collectedAt: Date,
    readonly settlement: 'paid' | 'waived' = 'paid',
  ) {}
}

/**
 * An item settled — paid OR waived — for any plan kind. The single settlement
 * fact: ci-training unlocks levels from it (kind='training-fee'), communications
 * notifies from it. Replaces the INSTALLMENT_PAID / ITEM_WAIVED pair.
 */
export class ReceivablesItemSettledEvent {
  constructor(
    readonly planId: number,
    readonly receivableItemId: number,
    readonly agreementId: number,
    readonly agreementKind: AgreementKind,
    readonly franchiseId: string,
    readonly franchiseeId: number | null,
    readonly courseInstructorId: number | null,
    readonly kind: 'down-payment' | 'installment' | 'training-fee' | 'renewal-fee',
    readonly settlement: 'paid' | 'waived',
    readonly paymentId: number | null,
    readonly sequenceNumber: number | null,
    readonly sortOrder: number,
    readonly metadata: Record<string, unknown> | null,
    readonly settledAt: Date,
  ) {}
}

export class ReceivablesInstallmentOverdueEvent {
  constructor(
    readonly planId: number,
    readonly agreementId: number,
    readonly franchiseId: string,
    readonly franchiseeId: number,
    readonly receivableItemId: number,
    readonly label: string,
    readonly dueAt: Date,
    readonly daysPastDue: number,
  ) {}
}

export class ReceivablesAgreementHoldAppliedEvent {
  constructor(
    readonly planId: number,
    readonly agreementId: number,
    readonly franchiseId: string,
    readonly franchiseeId: number,
    readonly receivableItemId: number,
    readonly holdReason: string,
    readonly appliedAt: Date,
  ) {}
}

export class ReceivablesAgreementHoldClearedEvent {
  constructor(
    readonly planId: number,
    readonly agreementId: number,
    readonly franchiseId: string,
    readonly franchiseeId: number,
    readonly clearedAt: Date,
  ) {}
}

export class ReceivablesInstallmentReminderRequestedEvent {
  constructor(
    readonly planId: number,
    readonly agreementId: number,
    readonly franchiseId: string,
    readonly franchiseeId: number,
    readonly receivableItemId: number,
    readonly label: string,
    readonly reminderType: 'due-today' | 'overdue',
    readonly dueAt: Date,
  ) {}
}


export class OrderPaidEvent {
  constructor(
    readonly orderId: number,
    readonly franchiseId: string,
    readonly franchiseeId: number,
    readonly items: OrderInventoryLine[],
  ) {}
}

export class OrderCreatedFreeEvent {
  constructor(
    readonly orderId: number,
    readonly franchiseId: string,
    readonly franchiseeId: number,
  ) {}
}

export class OrderCancelledEvent {
  constructor(
    readonly orderId: number,
    readonly franchiseId: string,
    readonly franchiseeId: number,
    readonly restoreStock: boolean,
    readonly adminId: number,
    readonly items: OrderInventoryLine[],
  ) {}
}

export class OrderShippedEvent {
  constructor(
    readonly orderId: number,
    readonly franchiseeId: number,
    readonly dcPdfPath: string,
  ) {}
}

export class SupplierOrderReceivedEvent {
  constructor(
    readonly supplierOrderId: number,
    readonly items: { inventoryId: number; receivedQty: number }[],
  ) {}
}

/** Emitted by course-instructor after CI training payment; order-management creates zero materials order. */
export class CiMaterialsOrderNeededEvent {
  constructor(
    readonly instructorId: number,
    readonly franchiseId: string,
    readonly franchiseeId: number,
  ) {}
}

export class OrderManagementOrderPaidEvent {
  constructor(
    readonly orderId: number,
    readonly franchiseId: string,
    readonly franchiseeId: number,
    readonly items: OrderAllocationLine[],
    /** Warehouse fulfilling this order (regional admin's warehouse, else central 1). */
    readonly locationId: number,
  ) {}
}

export class OrderManagementOrderCancelledEvent {
  constructor(
    readonly orderId: number,
    readonly franchiseId: string,
    readonly franchiseeId: number,
    readonly adminId: number | null,
    readonly items: OrderAllocationLine[],
    /** Warehouse to release stock back into (matches the order's fulfilling warehouse). */
    readonly locationId: number,
    readonly orderType?: string,
    readonly instructorIds?: number[],
  ) {}
}

export class InventoryManagementOrderAllocatedEvent {
  constructor(
    readonly orderId: number,
    readonly franchiseId: string,
    readonly franchiseeId: number,
    readonly items: OrderAllocationLine[],
    readonly locationId: number,
  ) {}
}

export class InventoryManagementOrderBackorderedEvent {
  constructor(
    readonly orderId: number,
    readonly franchiseId: string,
    readonly franchiseeId: number,
    readonly items: OrderAllocationLine[],
    readonly locationId: number,
  ) {}
}

export class InventoryManagementStockReleasedEvent {
  constructor(
    readonly orderId: number,
    readonly franchiseId: string,
    readonly franchiseeId: number,
    readonly items: OrderAllocationLine[],
    readonly locationId: number,
  ) {}
}

export class OrderManagementOrderReadyToShipEvent {
  constructor(
    readonly orderId: number,
    readonly franchiseId: string,
    readonly franchiseeId: number,
  ) {}
}

export class ProcurementPurchaseReceiptPostedEvent {
  constructor(
    readonly purchaseOrderId: number,
    readonly receiptId: number,
    readonly supplierId: number,
    readonly receivedBy: number,
    readonly items: ProcurementReceiptLine[],
    /** Destination warehouse the PO credits stock into. */
    readonly locationId: number,
  ) {}
}

export class InventoryManagementStockReceivedEvent {
  constructor(
    readonly purchaseOrderId: number,
    readonly receiptId: number,
    readonly items: ProcurementReceiptLine[],
    readonly locationId: number,
  ) {}
}

export class InventoryManagementStockBelowReorderPointDetectedEvent {
  constructor(
    readonly inventoryItemId: number,
    readonly itemName: string,
    readonly locationCode: string,
    readonly availableQty: number,
    readonly reorderPoint: number,
  ) {}
}

/**
 * Emitted after an admin posts a manual stock adjustment. Order-management
 * subscribes to positive adjustments to run the same FIFO backorder
 * replenishment that runs after a PO receipt. Negative adjustments
 * still emit (for audit/observability) but the replenish listener
 * skips them.
 */
export class InventoryManagementStockAdjustedEvent {
  constructor(
    readonly stockAdjustmentId: number,
    readonly inventoryItemId: number,
    readonly locationId: number,
    readonly deltaQty: number,
    readonly adjustedBy: number,
  ) {}
}

/** One issued certificate within a progression's issuance event. */
export interface IssuedCertificateInfo {
  certificateId: number;
  templateName: string;
  pdfBuffer: Buffer | null;
}

/**
 * Emitted once per progression when its certificates are issued (a level may
 * have many attached templates). Carries every issued cert so the listener can
 * send a single email with all PDFs attached.
 */
export class CertificateIssuedEvent {
  constructor(
    readonly progressionId: number,
    readonly studentId: number,
    readonly studentName: string,
    readonly studentEmail: string | null,
    readonly franchiseId: string,
    readonly franchiseeId: number,
    readonly programId: number,
    readonly levelId: number,
    readonly issueDate: string,
    readonly certificates: IssuedCertificateInfo[],
    readonly targetOrderId?: number,
    readonly marksObtained?: number | null,
  ) {}
}

export class CertificateDispatchedEvent {
  constructor(
    readonly certificateId: number,
    readonly progressionId: number,
    readonly studentId: number,
    readonly dispatchOrderId: number,
    readonly dispatchedAt: Date,
    readonly adminId: number,
    readonly franchiseId: string,
    readonly programId: number,
    readonly levelId: number,
  ) {}
}

export class CertificateDispatchRevertedEvent {
  constructor(
    readonly certificateId: number,
    readonly progressionId: number,
    readonly studentId: number,
    readonly previousDispatchOrderId: number,
    readonly revertedAt: Date,
    readonly reason: 'ORDER_CANCELLED',
  ) {}
}

export class IdCardIssuedEvent {
  constructor(
    readonly studentId: number,
    readonly studentName: string,
    readonly rollNo: string,
    readonly dateOfBirth: string,
    readonly franchiseId: string,
    readonly franchiseeId: number,
    readonly programId: number,
    readonly targetOrderId?: number,
  ) {}
}

export class ProcurementReplenishmentDraftCreatedEvent {
  constructor(
    readonly purchaseOrderId: number,
    readonly supplierId: number,
    readonly supplierName: string,
  ) {}
}

export class FulfillmentShipmentCreatedEvent {
  constructor(
    readonly shipmentId: number,
    readonly orderId: number,
    readonly franchiseId: string,
    readonly franchiseeId: number,
  ) {}
}

export class FulfillmentShipmentCancelledEvent {
  constructor(
    readonly shipmentId: number,
    readonly orderId: number,
    readonly franchiseId: string,
    readonly franchiseeId: number,
  ) {}
}

/** An outbox row exhausted its delivery retries (relay alert, never persisted). */
export class OutboxEventExhaustedEvent {
  constructor(
    readonly outboxEventId: number,
    readonly eventName: string,
    readonly aggregateId: string,
    readonly failureReason: string,
  ) {}
}

/** A CI training row was assigned to a concrete session (communications notifies the CI). */
export class CiTrainingSessionAssignedEvent {
  constructor(
    readonly instructorId: number,
    readonly trainingId: number,
    readonly trainingLevelId: number,
    readonly sessionId: number,
    readonly sessionDate: string,
    readonly region: string,
  ) {}
}
