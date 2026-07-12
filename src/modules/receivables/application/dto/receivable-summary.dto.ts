import {
  ReceivableItemKind,
  ReceivableItemStatus,
  ReceivableScheduleMode,
  ReceivableStanding,
} from "../../domain/value-objects/receivable-standing.value-object";
import type { ReceivableItemMetadata } from "../../domain/entities/receivable-item.entity";

export interface ReceivableSummaryItemDto {
  receivableItemId: number;
  label: string;
  kind: ReceivableItemKind;
  sequenceNumber: number | null;
  /** Legacy net amount, equal to `principalAmount`. */
  amount: number;
  /** Pre-GST principal of this EMI / down payment. */
  principalAmount: number;
  /** GST surcharge added when the parent agreement is GST-exclusive (else 0). */
  gstAmount: number;
  /** Actual Razorpay charge for this item (principal + gst). */
  payableAmount: number;
  /** TRUE when the parent agreement's franchise fee already includes GST. */
  isGstInclusive: boolean;
  status: ReceivableItemStatus;
  dueAt: Date | null;
  paidAt: Date | null;
  paymentId: number | null;
  waivedAt: Date | null;
  waivedBy: number | null;
  waiveReason: string | null;
  isInitialPayable: boolean;
  sortOrder: number;
  /** training-fee level ranges/snapshots + carried-item provenance. */
  metadata: ReceivableItemMetadata | null;
}

export interface ReceivableSummaryTotalsDto {
  principal: number;
  downPayment: number;
  installmentPrincipal: number;
  paidAmount: number;
  outstandingAmount: number;
  overdueAmount: number;
  installmentCount: number;
  paidItemCount: number;
  outstandingItemCount: number;
  /** Sum of `gstAmount` across all items. Zero when the plan is GST-inclusive. */
  gstAmount: number;
  /** Sum of `payableAmount` across all items (principal + gst). */
  payableAmount: number;
  /** Sum of `gstAmount` across paid items. */
  gstPaidAmount: number;
  /** Sum of `payableAmount` across paid items — what the franchisee actually paid. */
  payablePaidAmount: number;
  /** Sum of `gstAmount` across unpaid items. */
  gstOutstandingAmount: number;
  /** Sum of `payableAmount` across unpaid items — what the franchisee still owes. */
  payableOutstandingAmount: number;
  /** Sum of `gstAmount` across overdue items. */
  gstOverdueAmount: number;
  /** Sum of `payableAmount` across overdue items. */
  payableOverdueAmount: number;
}

export interface ReceivableInstallmentSummaryDto {
  planId: number;
  agreementId: number;
  franchiseId: string;
  franchiseeId: number | null;
  standing: ReceivableStanding;
  /** anchored = date-driven EMI; sequential = CI training unlock. */
  scheduleMode: ReceivableScheduleMode;
  holdReason: string | null;
  cycleDay: number;
  shortMonthThresholdDays: number;
  anchorPaidAt: Date | null;
  principal: number;
  totals: ReceivableSummaryTotalsDto;
  initialPayableItem: ReceivableSummaryItemDto | null;
  nextDueItem: ReceivableSummaryItemDto | null;
  downPayment: ReceivableSummaryItemDto | null;
  installments: ReceivableSummaryItemDto[];
  items: ReceivableSummaryItemDto[];
}

export interface ReceivableCompactSummaryDto {
  hasPlan: boolean;
  planId: number | null;
  agreementId: number | null;
  franchiseId: string | null;
  standing: ReceivableStanding | null;
  holdReason: string | null;
  paidAmount: number;
  outstandingAmount: number;
  overdueAmount: number;
  nextDueAt: Date | null;
  nextDueAmount: number | null;
  initialPayableLabel: string | null;
  /** Sum of GST across all items in the plan. Zero when inclusive. */
  gstAmount: number;
  /** Sum of payable (principal + GST) across paid items. */
  payablePaidAmount: number;
  /** Sum of payable across unpaid items. */
  payableOutstandingAmount: number;
  /** Total EMI count (down-payment + installments). */
  installmentCount: number;
  /** Number of items already marked paid. */
  paidItemCount: number;
}

export interface ReceivableFranchiseeSummaryDto extends ReceivableCompactSummaryDto {
  initialPayableItem: ReceivableSummaryItemDto | null;
  nextDueItem: ReceivableSummaryItemDto | null;
  paymentHistoryCount: number;
}
