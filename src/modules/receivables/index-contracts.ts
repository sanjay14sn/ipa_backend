/**
 * The receivables context's cross-module READ contract.
 *
 * Import-free — that leaf property is what lets ReceivablesReadModule be safely
 * importable from billing, which receivables itself commands. Without it,
 * billing reading "what does this franchisee owe next" required importing the
 * whole ReceivablesModule, and that mutual import was the billing <-> receivables
 * cycle.
 */

export const RECEIVABLES_READER = Symbol("RECEIVABLES_READER");

/** The next thing a franchisee owes on an agreement, ready for checkout. */
export interface PayableItemView {
  receivableItemId: number;
  amount: number;
  label: string;
  kind: string;
  agreementId: number;
  franchiseId: string;
}

export interface ReceivablesReader {
  /**
   * The agreement's initial payable item (down payment or first installment),
   * regardless of whether it is still outstanding.
   */
  getAgreementInitialPayableItem(input: {
    agreementId: number;
    franchiseeId: number;
  }): Promise<PayableItemView | null>;

  /**
   * The next OUTSTANDING item: the initial one if still unpaid and unwaived,
   * otherwise the earliest due unpaid installment.
   */
  getNextPayableItemForAgreement(input: {
    agreementId: number;
    franchiseeId: number;
  }): Promise<PayableItemView | null>;
}
