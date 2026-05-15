# Flow 09 Schema

New `receivables`-owned tables:
- `receivable_templates`
- `receivable_plans`
- `receivable_items`
- `receivable_actions`

`billing` table extension:
- `franchisee_payments.agreementId`
- `franchisee_payments.receivableItemId`

Important schema rules:
- template uniqueness by onboarding source draft id
- plan uniqueness by agreement id
- action uniqueness by action key
- plan/item rows own standing, due-at, paid-at, and payment linkage
