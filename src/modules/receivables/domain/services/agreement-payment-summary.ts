import { ReceivablePlanAggregate } from "../entities/receivable-plan.aggregate";
import type {
  ReceivableInstallmentSummaryDto,
  ReceivableSummaryItemDto,
} from "../../application/dto/receivable-summary.dto";

/**
 * Pure agreement payment-summary arithmetic.
 *
 * Extracted from ReceivablePlanService so the cross-context read adapter can
 * produce identical summaries WITHOUT depending on that service — which injects
 * CONTRACTING_READER and BillingCommandFacade and so cannot live in a leaf
 * module. One implementation, two callers, no drift.
 *
 * Pure functions of the aggregate plus party facts: no repository, no clock, no
 * injected state.
 */

export function money(amount: number) {
  return Number(Number(amount).toFixed(2));
}

export function toSummaryItem(
  item: ReturnType<ReceivablePlanAggregate["toProps"]>["items"][number],
): ReceivableSummaryItemDto {
  return {
    receivableItemId: item.id,
    label: item.label,
    kind: item.kind,
    sequenceNumber: item.sequenceNumber,
    // `amount` kept on the wire = pre-GST principal (billing re-applies GST).
    amount: Number(item.principalAmount),
    principalAmount: Number(item.principalAmount),
    gstAmount: Number(item.gstAmount),
    payableAmount: Number(item.payableAmount),
    isGstInclusive: Boolean(item.isGstInclusive),
    status: item.status,
    dueAt: item.dueAt,
    paidAt: item.paidAt,
    paymentId: item.paymentId,
    waivedAt: item.waivedAt ?? null,
    waivedBy: item.waivedBy ?? null,
    waiveReason: item.waiveReason ?? null,
    isInitialPayable: item.isInitialPayable,
    sortOrder: item.sortOrder,
    metadata: item.metadata ?? null,
  };
}

export function buildAgreementPaymentSummary(
  plan: ReceivablePlanAggregate | null,
  party: { franchiseId: string; franchiseeId: number | null },
): ReceivableInstallmentSummaryDto | null {
  if (!plan) return null;
  const props = plan.toProps();
  const initial = plan.initialPayableItem();
  const items = props.items
    .slice()
    .filter((item) => item.status !== "cancelled")
    .sort((left, right) => left.sortOrder - right.sortOrder)
    .map((item) => toSummaryItem(item));
  const paidItems = items.filter((item) => item.paidAt);
  const unpaidItems = items.filter(
    (item) => !item.paidAt && item.status !== "waived",
  );
  const overdueItems = unpaidItems.filter(
    (item) => item.status === "overdue",
  );
  const nextDue = unpaidItems
    .filter((item) => item.dueAt)
    .sort((left, right) => {
      const leftAt = left.dueAt?.getTime() ?? 0;
      const rightAt = right.dueAt?.getTime() ?? 0;
      return leftAt - rightAt;
    })[0];
  const downPayment =
    items.find((item) => item.kind === "down-payment") ?? null;
  const installments = items.filter(
    (item) => item.kind !== "down-payment",
  );
  const initialProps = initial?.toProps();
  const initialPayableItem =
    initialProps == null ? null : toSummaryItem(initialProps);
  const paidAmount = money(
    paidItems.reduce((sum, item) => sum + Number(item.amount), 0),
  );
  const outstandingAmount = money(
    unpaidItems.reduce((sum, item) => sum + Number(item.amount), 0),
  );
  const overdueAmount = money(
    overdueItems.reduce((sum, item) => sum + Number(item.amount), 0),
  );
  const downPaymentAmount = money(Number(downPayment?.amount ?? 0));
  const installmentPrincipal = money(
    installments.reduce((sum, item) => sum + Number(item.amount), 0),
  );
  const principal = money(downPaymentAmount + installmentPrincipal);

  const gstAmount = money(
    items.reduce((sum, item) => sum + Number(item.gstAmount ?? 0), 0),
  );
  const payableAmount = money(
    items.reduce(
      (sum, item) => sum + Number(item.payableAmount ?? item.amount),
      0,
    ),
  );
  const gstPaidAmount = money(
    paidItems.reduce((sum, item) => sum + Number(item.gstAmount ?? 0), 0),
  );
  const payablePaidAmount = money(
    paidItems.reduce(
      (sum, item) => sum + Number(item.payableAmount ?? item.amount),
      0,
    ),
  );
  const gstOutstandingAmount = money(
    unpaidItems.reduce((sum, item) => sum + Number(item.gstAmount ?? 0), 0),
  );
  const payableOutstandingAmount = money(
    unpaidItems.reduce(
      (sum, item) => sum + Number(item.payableAmount ?? item.amount),
      0,
    ),
  );
  const gstOverdueAmount = money(
    overdueItems.reduce((sum, item) => sum + Number(item.gstAmount ?? 0), 0),
  );
  const payableOverdueAmount = money(
    overdueItems.reduce(
      (sum, item) => sum + Number(item.payableAmount ?? item.amount),
      0,
    ),
  );

  return {
    planId: props.id,
    agreementId: props.agreementId,
    franchiseId: party.franchiseId,
    franchiseeId: party.franchiseeId,
    standing: props.standing,
    scheduleMode: props.scheduleMode,
    holdReason: props.holdReason,
    cycleDay: props.cycleDay,
    shortMonthThresholdDays: props.shortMonthThresholdDays,
    anchorPaidAt: props.anchorPaidAt,
    principal,
    totals: {
      principal,
      downPayment: downPaymentAmount,
      installmentPrincipal,
      paidAmount,
      outstandingAmount,
      overdueAmount,
      installmentCount: installments.length,
      paidItemCount: paidItems.length,
      outstandingItemCount: unpaidItems.length,
      gstAmount,
      payableAmount,
      gstPaidAmount,
      payablePaidAmount,
      gstOutstandingAmount,
      payableOutstandingAmount,
      gstOverdueAmount,
      payableOverdueAmount,
    },
    initialPayableItem,
    nextDueItem: nextDue ?? null,
    downPayment,
    installments,
    items,
  };
}
