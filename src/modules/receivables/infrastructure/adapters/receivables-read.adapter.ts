import { Inject, Injectable } from "@nestjs/common";
import {
  CONTRACTING_READER,
  type ContractingReader,
} from "@contracting/index-contracts";
import { ReceivablePlanRepository } from "../repositories/receivable-plan.repository";
import { buildAgreementPaymentSummary } from "../../domain/services/agreement-payment-summary";
import type {
  PayableItemView,
  ReceivablesReader,
} from "../../index-contracts";

/**
 * RECEIVABLES_READER — what billing needs to price a checkout.
 *
 * Depends on the plan repository and the contracting READ token only, never on
 * ReceivablePlanService: that service injects BillingCommandFacade, so binding
 * it here would reinstate the billing <-> receivables cycle behind a token.
 *
 * The summary arithmetic is the shared pure builder, so this and
 * ReceivablePlanService cannot produce different numbers.
 */
@Injectable()
export class ReceivablesReadAdapter implements ReceivablesReader {
  constructor(
    private readonly plans: ReceivablePlanRepository,
    @Inject(CONTRACTING_READER)
    private readonly contracting: ContractingReader,
  ) {}

  /** Parties resolve through the agreement — the plan carries only agreementId. */
  private async summaryFor(agreementId: number, franchiseeId: number) {
    const plan = await this.plans.findByFranchiseeAndAgreement(
      agreementId,
      franchiseeId,
    );
    if (!plan) return null;
    const agreement = await this.contracting.getAgreementById(agreementId);
    return buildAgreementPaymentSummary(plan, {
      franchiseId: agreement.franchiseId,
      franchiseeId: agreement.franchiseeId ?? null,
    });
  }

  async getAgreementInitialPayableItem(input: {
    agreementId: number;
    franchiseeId: number;
  }): Promise<PayableItemView | null> {
    const summary = await this.summaryFor(input.agreementId, input.franchiseeId);
    if (!summary?.initialPayableItem) return null;
    return {
      receivableItemId: summary.initialPayableItem.receivableItemId,
      amount: summary.initialPayableItem.amount,
      label: summary.initialPayableItem.label,
      kind: summary.initialPayableItem.kind,
      agreementId: summary.agreementId,
      franchiseId: summary.franchiseId,
    };
  }

  async getNextPayableItemForAgreement(input: {
    agreementId: number;
    franchiseeId: number;
  }): Promise<PayableItemView | null> {
    const summary = await this.summaryFor(input.agreementId, input.franchiseeId);
    if (!summary) return null;

    const payableItem =
      summary.initialPayableItem &&
      !summary.initialPayableItem.paidAt &&
      summary.initialPayableItem.status !== "waived"
        ? summary.initialPayableItem
        : (summary.items
            .filter(
              (item) =>
                item.kind !== "down-payment" &&
                item.paidAt == null &&
                item.status !== "waived" &&
                item.status !== "cancelled",
            )
            .sort((left, right) => {
              const leftAt = left.dueAt?.getTime() ?? Number.MAX_SAFE_INTEGER;
              const rightAt = right.dueAt?.getTime() ?? Number.MAX_SAFE_INTEGER;
              if (leftAt !== rightAt) return leftAt - rightAt;
              return left.sortOrder - right.sortOrder;
            })[0] ?? null);

    if (!payableItem) return null;

    return {
      receivableItemId: payableItem.receivableItemId,
      amount: payableItem.amount,
      label: payableItem.label,
      kind: payableItem.kind,
      agreementId: summary.agreementId,
      franchiseId: summary.franchiseId,
    };
  }
}
