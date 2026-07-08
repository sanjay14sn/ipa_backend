/**
 * Franchise application-review states ONLY. Operational status (whether the
 * franchise is "active") is NO LONGER stored here — it is derived from the
 * franchise's agreements (count of Valid agreements). The legacy operational
 * values `Active`/`Suspended`/`Inactive` were removed; the migration
 * `20260603120000-derive-operational-status-slim-review-fields.sql` remaps any
 * existing rows to `Approved` before this enum is consulted at runtime.
 */
export enum FranchiseStatus {
  Pending = 'Pending',
  Approved = 'Approved',
  Rejected = 'Rejected',
}

export enum FranchiseType {
  Area = 'Area',
  Master = 'Master',
  School = 'School',
  Regular = 'Regular',
}

export enum OrderType {
  STUDENT_LEVEL_REQUEST = 'STUDENT_LEVEL_REQUEST',
  STUDENT_CUSTOM_ORDER = 'STUDENT_CUSTOM_ORDER',
  CI_TRAINING = 'CI_TRAINING',
  CERTIFICATE_DISPATCH = 'CERTIFICATE_DISPATCH',
  ID_CARD_DISPATCH = 'ID_CARD_DISPATCH',
  FRANCHISE_KIT = 'FRANCHISE_KIT',
}

export enum OrderPaymentStatus {
  FREE = 'FREE',
  PENDING = 'PENDING',
  PAID = 'PAID',
  FAILED = 'FAILED',
  /** Payment was returned to the payer after the order was cancelled. */
  REFUNDED = 'REFUNDED',
}

export enum OrderLifecycleStatus {
  ACTIVE = 'ACTIVE',
  CANCELLED = 'CANCELLED',
}

export enum OrderAllocationStatus {
  PENDING_ALLOCATION = 'PENDING_ALLOCATION',
  ALLOCATED = 'ALLOCATED',
  BACKORDERED = 'BACKORDERED',
  RELEASED = 'RELEASED',
}

export enum OrderFulfillmentStatus {
  PENDING_ALLOCATION = 'PENDING_ALLOCATION',
  BACKORDERED = 'BACKORDERED',
  READY_TO_SHIP = 'READY_TO_SHIP',
  SHIPPED = 'SHIPPED',
  DELIVERED = 'DELIVERED',
  CANCELLED = 'CANCELLED',
}

export enum ShipmentStatus {
  VERIFIED = 'VERIFIED',
  SHIPPED = 'SHIPPED',
  DELIVERED = 'DELIVERED',
  CANCELLED = 'CANCELLED',
}

export enum InventoryLifecycleStatus {
  ACTIVE = 'ACTIVE',
  OBSOLETE = 'OBSOLETE',
  DISCONTINUED = 'DISCONTINUED',
}

export enum InventoryType {
  SALEABLE = 'SALEABLE',
  PACKAGING = 'PACKAGING',
  MARKETING = 'MARKETING',
  ADMIN_CONSUMABLE = 'ADMIN_CONSUMABLE',
}

export enum PurchaseOrderStatus {
  DRAFT = 'DRAFT',
  CONFIRMED = 'CONFIRMED',
  PARTIALLY_RECEIVED = 'PARTIALLY_RECEIVED',
  RECEIVED = 'RECEIVED',
  CANCELLED = 'CANCELLED',
}

export enum OutboxEventStatus {
  PENDING = 'PENDING',
  PUBLISHED = 'PUBLISHED',
  FAILED = 'FAILED',
  EXHAUSTED = 'EXHAUSTED',
}

export enum PaymentType {
  FRANCHISE_FEE = 'FRANCHISE_FEE',
  PROGRAM_FEE = 'PROGRAM_FEE',
  ORDER_PAYMENT = 'ORDER_PAYMENT',
  CI_TRAINING_FEE = 'CI_TRAINING_FEE',
  SUBSCRIPTION = 'SUBSCRIPTION',
  RENEWAL_FEE = 'RENEWAL_FEE',
}

export enum PaymentRecordStatus {
  Pending = 'Pending',
  Completed = 'Completed',
  Failed = 'Failed',
  Refunding = 'Refunding',
  Refunded = 'Refunded',
  RefundFailed = 'RefundFailed',
}

export enum StockMovementReason {
  ORDER_CONFIRMED = 'ORDER_CONFIRMED',
  ORDER_CANCELLED = 'ORDER_CANCELLED',
  SUPPLIER_RECEIVED = 'SUPPLIER_RECEIVED',
  MANUAL_ADJUSTMENT = 'MANUAL_ADJUSTMENT',
  SHIPMENT_CANCELLED = 'SHIPMENT_CANCELLED',
  PROCUREMENT_RECEIPT = 'PROCUREMENT_RECEIPT',
  ORDER_RESERVE = 'ORDER_RESERVE',
  ORDER_BACKORDER = 'ORDER_BACKORDER',
  ORDER_DEALLOCATE = 'ORDER_DEALLOCATE',
  ORDER_CANCEL_RELEASE = 'ORDER_CANCEL_RELEASE',
  ORDER_FULFILL = 'ORDER_FULFILL',
  CYCLE_COUNT_ADJUSTMENT = 'CYCLE_COUNT_ADJUSTMENT',
  DAMAGE_WRITE_OFF = 'DAMAGE_WRITE_OFF',
  SYSTEM_RECONCILIATION = 'SYSTEM_RECONCILIATION',
}

/**
 * Course-Instructor application/onboarding workflow states ONLY. Operational
 * status (valid / expired / void) is NO LONGER stored here — it is derived
 * from the instructor's latest CI agreement (see `CiOperationalStatus`). The
 * legacy operational values `Active`/`Inactive` were removed; the migration
 * `20260603120000-derive-operational-status-slim-review-fields.sql` remaps
 * existing rows (`Active`→`Training`, `Inactive`→`Rejected`) before this enum
 * is consulted at runtime. The login/credential gate lives on the separate
 * `course_instructor.isActive` boolean, which is unaffected.
 */
export enum CiStatus {
  Pending = 'Pending',
  Approved = 'Approved',
  Rejected = 'Rejected',
  Payment = 'Payment',
  Training = 'Training',
}

/**
 * Derived CI operational standing — NOT stored on `course_instructor`.
 * Computed from the latest `ci_agreement` ("latest wins"):
 * `Valid`→valid, `Expired`→expired, `Void`/`Suspended`/none→void.
 */
export type CiOperationalStatus = 'valid' | 'expired' | 'void';

/**
 * Agreement lifecycle (post-refactor). The agreement is the SOLE determiner
 * of program scope state.
 *
 * - `Draft`     reserved (not used in the standard request-approval flow;
 *               kept for admin work-in-progress drafts)
 * - `Approved`  admin filled all mandatory terms and approved; awaiting
 *               franchisee signature + payment
 * - `Valid`     signed=true AND payment linked (the agreement is in force)
 * - `Suspended` admin paused a Valid agreement (can be reactivated)
 * - `Void`      permanently cancelled (also the terminal state for a
 *               rejected initial request)
 *
 * Legacy values that previously existed (`PendingSignature`, `Signed`,
 * `Expired`) are intentionally NOT present here — the migration
 * `20260522120100-agreement-status-refactor.sql` remaps any existing rows
 * to the new values before this enum is consulted at runtime.
 */
export enum AgreementStatus {
  Draft = 'Draft',
  Approved = 'Approved',
  Valid = 'Valid',
  Suspended = 'Suspended',
  Void = 'Void',
  Expired = 'Expired',
}

export enum AgreementType {
  NEW_FRANCHISE = 'NEW_FRANCHISE',
  NEW_PROGRAM = 'NEW_PROGRAM',
  RENEWAL = 'RENEWAL',
  CI_AGREEMENT = 'CI_AGREEMENT',
}

export enum PaymentPayerType {
  FRANCHISEE = 'FRANCHISEE',
  COURSE_INSTRUCTOR = 'COURSE_INSTRUCTOR',
}

export enum NotificationRecipientType {
  admin = 'admin',
  franchisee = 'franchisee',
}

/**
 * Program request lifecycle — purely historical record.
 *
 * After the agreement-status refactor, the `program_requests` table no longer
 * drives UI state. The linked Agreement's `status` is the single source of
 * truth. ProgramRequest only records: who asked for what, when, and what the
 * admin decided.
 *
 * - `Pending`  franchisee submitted; admin has not yet approved or rejected
 * - `Approved` admin approved; an Agreement (status=Approved) was spawned
 *              in the same transaction
 * - `Rejected` admin rejected the request; no Agreement was created
 */
export enum ProgramRequestStatus {
  Pending = 'Pending',
  Approved = 'Approved',
  Rejected = 'Rejected',
}
