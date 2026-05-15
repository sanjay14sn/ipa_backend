# billing Flow 09 Delta

- Action: Update
- Role: capture and verify receivable-item-backed payments
- Events published: `billing.payment-captured`
- Read-port impact: add `IReceivableItemReadFacade`
- Persistence impact: extend `franchisee_payments` with `agreementId` and `receivableItemId`
