import {
  ReceivableItemKind,
  ReceivableItemStatus,
  ReceivableStanding,
} from '../../domain/value-objects/receivable-standing.value-object';

export interface ReceivableSummaryItemDto {
  receivableItemId: number;
  label: string;
  kind: ReceivableItemKind;
  sequenceNumber: number | null;
  amount: number;
  status: ReceivableItemStatus;
  dueAt: Date | null;
  paidAt: Date | null;
  paymentId: number | null;
  isInitialPayable: boolean;
  sortOrder: number;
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
}

export interface ReceivableInstallmentSummaryDto {
  planId: number;
  agreementId: number;
  franchiseId: string;
  franchiseeId: number;
  standing: ReceivableStanding;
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
}

export interface ReceivableFranchiseeSummaryDto
  extends ReceivableCompactSummaryDto {
  initialPayableItem: ReceivableSummaryItemDto | null;
  nextDueItem: ReceivableSummaryItemDto | null;
  paymentHistoryCount: number;
}
