export const RECEIVABLE_ITEM_KINDS = [
  "down-payment",
  "installment",
  "training-fee",
  "renewal-fee",
] as const;
export type ReceivableItemKind = (typeof RECEIVABLE_ITEM_KINDS)[number];

/** Kinds whose lifecycle is driven by due dates (anchored plans). */
export const DATE_DRIVEN_KINDS: readonly ReceivableItemKind[] = [
  "down-payment",
  "installment",
  "renewal-fee",
] as const;

export const RECEIVABLE_ITEM_STATUSES = [
  "scheduled",
  "due",
  "paid",
  "overdue",
  "waived",
  "cancelled",
] as const;
export type ReceivableItemStatus = (typeof RECEIVABLE_ITEM_STATUSES)[number];

/** Item statuses that end an item's life (nothing further can happen to it). */
export const TERMINAL_ITEM_STATUSES: readonly ReceivableItemStatus[] = [
  "paid",
  "waived",
  "cancelled",
] as const;

/** Item statuses that count as money-settled (paid or forgiven). */
export const SETTLED_ITEM_STATUSES: readonly ReceivableItemStatus[] = [
  "paid",
  "waived",
] as const;

export const RECEIVABLE_STANDINGS = [
  "awaiting-initial-payment",
  "current",
  "grace",
  "on-hold",
  "completed",
  /**
   * Agreement lapsed (EXPIRED) with the plan unresolved: items are inert —
   * they stop marching to due/overdue and never gate the portal. A renewal's
   * carry/cancel or a void resolves the plan to `closed`.
   */
  "frozen",
  /** Terminal: plan resolved by supersession/void (items carried or cancelled). */
  "closed",
] as const;
export type ReceivableStanding = (typeof RECEIVABLE_STANDINGS)[number];

/** Plan schedule mode: anchored = date-driven EMI; sequential = CI training unlock. */
export const RECEIVABLE_SCHEDULE_MODES = ["anchored", "sequential"] as const;
export type ReceivableScheduleMode =
  (typeof RECEIVABLE_SCHEDULE_MODES)[number];
