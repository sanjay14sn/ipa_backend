# Flow 09: Recurring Agreement Installments And Compliance

## Goal

Capture onboarding installment configuration during admin term entry, collect the first agreement-page payment, schedule later monthly installments, and enforce payment compliance through receivables-owned standing.

---

## Trigger

This flow begins when onboarding terms are saved with installment mode enabled and continues after `contracting.agreement-issued` creates the live agreement record.

---

## Actors

- admin
- franchisee
- receivables scheduler
- billing gateway integration

---

## Participating Contexts

- `receivables`
- `billing`
- `contracting`
- `franchise-network`
- `partner-identity`
- `communications`

---

## Happy Path

1. Admin saves onboarding terms with installment configuration.
2. `receivables` upserts the onboarding receivable template.
3. Approval validates the receivable template when installment mode is selected.
4. `contracting.agreement-issued` creates the live receivable plan.
5. The agreement page reads the initial payable item and compact EMI summary from `receivables`; the full EMI split-up is available through an explicit schedule/plan read.
6. The franchisee signs the agreement.
7. `billing` initiates and verifies payment for the initial payable item.
8. `receivables` marks that item paid and anchors recurring due dates from the payment month.
9. `receivables.initial-payable-collected` activates the franchise once signing is already complete.
10. Daily receivables evaluation emits reminders, overdue transitions, hold, and hold clearance when applicable.

---

## Alternate Or Failure Paths

- installment mode selected but no valid template exists: approval fails
- agreement signed but initial payable not completed: franchise remains payment-only
- installment overdue: standing enters `grace`, then `on-hold`
- cure payment clears the hold automatically
- replayed events must not duplicate plans, payments, or reminder actions

---

## Acceptance Criteria

- onboarding can persist down payment and installment month configuration
- agreement view exposes the correct initial payable item
- admin agreement/franchise-management views expose the receivables-owned EMI split-up without duplicating truth into other contexts
- franchisee default views expose compact EMI status, next due, and history affordances; full schedule is on demand
- billing can initiate payment by `receivableItemId`
- the first recurring due date follows the fixed 3rd-of-month rule
- activation depends on signing plus `receivables.initial-payable-collected`
- operational access guard uses receivables standing

---

## Out Of Scope

- partial payments
- late fees and waivers
- auto-debit
- non-onboarding recurring streams
