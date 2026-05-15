# Flow 08 Context Delta: communications

## Action

- `Update`

## Role Of The Context In This Flow

`communications` is a side-effect participant in Flow 08.

It may notify admins about:
- low stock
- cycle count variance
- replenishment draft creation

---

## Business Logic Added Or Changed By This Flow

No inventory or procurement truth is owned by `communications`.

---

## Events Published And Subscribed In This Flow

### Published
- none required

### Subscribed
- `inventory-management.stock-below-reorder-point-detected`
- `inventory-management.cycle-count-variance-detected`
- `procurement.replenishment-draft-created`

---

## Repository And Read-Port Impact

No new cross-context write repository is introduced.

---

## Application-Service Impact

Likely supporting service files:
- `send-low-stock-alert.service.ts`
- `send-cycle-count-variance-alert.service.ts`
- `send-replenishment-draft-notification.service.ts`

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

- replenishment draft ownership
- cycle count ownership

---

## Acceptance Criteria For This Context In Flow 08

`communications` is correctly specified when:
- it remains side-effect only
- it does not become the owner of monitoring or replenishment truth
