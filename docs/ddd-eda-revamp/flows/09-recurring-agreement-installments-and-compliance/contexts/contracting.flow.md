# contracting Flow 09 Delta

- Action: Update
- Role: publish `contracting.agreement-issued` and expose agreement views enriched by receivables summary
- Events published: `contracting.agreement-issued`
- Read-port impact: agreement detail reads `receivables` summary and standing
- Persistence impact: no receivables standing columns in contracting tables
