# Flow 07 Context Delta: communications

## Action

- `Update`

## Role Of The Context In This Flow

`communications` is a side-effect participant in Flow 07.

It may notify users about shipment creation and later shipment milestones.

---

## Business Logic Added Or Changed By This Flow

No shipment truth is owned by `communications`.

---

## Events Published And Subscribed In This Flow

### Published
- none required

### Subscribed
- `fulfillment.shipment-created`

---

## Repository And Read-Port Impact

No new cross-context write repository is introduced.

---

## Application-Service Impact

Likely supporting service files:
- `send-shipment-created-notification.service.ts`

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

- readiness ownership
- shipment execution ownership

---

## Acceptance Criteria For This Context In Flow 07

`communications` is correctly specified when:
- it remains side-effect only
- it does not become the owner of readiness or shipment truth
