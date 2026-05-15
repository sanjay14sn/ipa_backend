# Flow 06 Context Delta: communications

## Action

- `Update`

## Role Of The Context In This Flow

`communications` is a side-effect participant in Flow 06.

It may notify:
- franchisees about backordered orders
- admins about important allocation failures

---

## Business Logic Added Or Changed By This Flow

No order or inventory truth is owned by `communications`.

---

## Events Published And Subscribed In This Flow

### Published
- none required

### Subscribed
- `inventory-management.order-backordered`
- `order-management.order-cancelled`

---

## Repository And Read-Port Impact

No new cross-context write repository is introduced.

---

## Application-Service Impact

Likely supporting service files:
- `send-order-backordered-notification.service.ts`
- `send-order-cancelled-notification.service.ts`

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

- stock reservation
- order state ownership

---

## Acceptance Criteria For This Context In Flow 06

`communications` is correctly specified when:
- it remains a subscriber only
- it does not become the owner of order or inventory outcomes
