# Flow 09 Events

Required events:
- `contracting.agreement-issued`
- `billing.payment-captured`
- `receivables.initial-payable-collected`
- `receivables.installment-paid`
- `receivables.installment-overdue`
- `receivables.agreement-hold-applied`
- `receivables.agreement-hold-cleared`
- `receivables.installment-reminder-requested`

Key notes:
- `billing.payment-captured` must include `agreementId` and `receivableItemId` when the payment belongs to a receivable plan
- `receivables.initial-payable-collected` is the activation handoff for installment-backed onboarding
- reminder, overdue, and hold actions must be idempotent per plan/item/action key
