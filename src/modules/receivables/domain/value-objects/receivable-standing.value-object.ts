export const RECEIVABLE_SOURCE_DRAFT_TYPE = "onboarding-application" as const;
export const RECEIVABLE_SOURCE_TYPE = "agreement" as const;

export type ReceivableSourceDraftType = typeof RECEIVABLE_SOURCE_DRAFT_TYPE;
export type ReceivableSourceType = typeof RECEIVABLE_SOURCE_TYPE;

export const RECEIVABLE_ITEM_KINDS = ["down-payment", "installment"] as const;
export type ReceivableItemKind = (typeof RECEIVABLE_ITEM_KINDS)[number];

export const RECEIVABLE_ITEM_STATUSES = [
  "scheduled",
  "due",
  "paid",
  "overdue",
  "waived",
] as const;
export type ReceivableItemStatus = (typeof RECEIVABLE_ITEM_STATUSES)[number];

export const RECEIVABLE_STANDINGS = [
  "awaiting-initial-payment",
  "current",
  "grace",
  "on-hold",
  "completed",
] as const;
export type ReceivableStanding = (typeof RECEIVABLE_STANDINGS)[number];
