# receivables Flow 09 Delta

- Action: Create
- Role: owning bounded context for installment templates, live plans, reminders, overdue, hold, and standing
- Events published: all `receivables.*` events used by this flow
- Events subscribed: `contracting.agreement-issued`, `billing.payment-captured`
- Repository impact: new receivable repositories and read facades
- Persistence impact: new receivable tables
