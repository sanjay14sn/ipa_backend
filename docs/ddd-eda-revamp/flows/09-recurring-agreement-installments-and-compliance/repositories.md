# Flow 09 Repositories

Receivables-owned persistence must support:
- find/upsert/clear template by onboarding source draft id
- find plan by agreement id
- find plan by franchise id
- find plan by receivable item id
- create and save plan
- list open plans
- record receivable actions once per action key

Required read-only ports:
- `IReceivableDraftTemplateReadFacade`
- `IAgreementReceivableSummaryReadFacade`
- `IOperationalStandingReadFacade`
- `IReceivableItemReadFacade`

Not required yet:
- generic CRUD-only repositories
- write access from non-owning contexts
- accounting or ledger repositories
