# Flow 05 Context Delta: communications

## Action

- `Update`

## Role Of The Context In This Flow

`communications` is a side-effect participant in Flow 05.

It may notify admins about:
- receipt variance
- important inbound supply outcomes

---

## Business Logic Added Or Changed By This Flow

No procurement or inventory truth is owned by `communications`.

The flow only documents optional admin-visible messaging reactions.

---

## Events Published And Subscribed In This Flow

### Published
- none required

### Subscribed
- `procurement.purchase-receipt-posted`

---

## Repository And Read-Port Impact

No new cross-context write repository is introduced.

---

## Application-Service Impact

Likely supporting service files:
- `send-procurement-receipt-notification.service.ts`

---

## Persistence Impact

Existing notification dispatch persistence is sufficient.

---

## Required Source Tree Or File Impact

Potential additions remain inside:

```text
src/modules/communications/application/services/
```

---

## Out Of Scope In This Flow

- supplier ownership
- stock mutation
- purchase order status ownership

---

## Acceptance Criteria For This Context In Flow 05

`communications` is correctly specified when:
- it remains side-effect only
- it does not become the owner of receipt or stock truth
