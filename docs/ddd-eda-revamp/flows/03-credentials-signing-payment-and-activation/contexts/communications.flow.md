# Flow 03 Context Delta: communications

## Action

- `Update`

## Role Of The Context In This Flow

`communications` remains a side-effect context in Flow 03.

It is responsible for:
- sending credential email after `partner-identity.franchisee-credentials-issued`
- optionally sending agreement-ready or signing-ready messaging if the product needs it
- sending activation or welcome messaging after `franchise-network.franchise-activated`

---

## Business Logic Added By This Flow

Flow 03 extends the existing communications role to new source events:
- credential-issued messaging
- optional agreement/signing messaging
- activation or welcome messaging

These remain side effects only.

---

## Events Published And Subscribed In This Flow

### Subscribed
- `partner-identity.franchisee-credentials-issued`
- `billing.payment-captured` if a payment-success message is later needed
- `franchise-network.franchise-activated`

### Published
- none required

Optional observability events remain optional:
- `communications.notification-sent`
- `communications.notification-failed`

---

## Repository Impact

No new public repository contract is required beyond:
- `INotificationDispatchRepository`

The existing `findByCorrelationId`, `create`, and `update` surface remains sufficient.

---

## Application-Service Impact

Likely service additions:
- `send-credentials-issued-notification.service.ts`
- `send-activation-notification.service.ts`

The existing listener and dispatch pattern remains valid.

---

## Persistence Impact

No new required communications-owned table is added in Flow 03.

`notification_dispatches` remains sufficient for the new side effects.

---

## Required Source Tree Or File Impact

Key file additions or updates:
- listener routing for new source events
- credential-issued notification service
- activation notification service

---

## Out Of Scope In This Flow

- ownership of credential, signing, payment, or activation truth
- mandatory observability event contracts
- workflow decisions that belong in source contexts

Current-state note:
- the current implementation emails credentials too early
- Flow 03 moves that messaging to after `partner-identity.franchisee-credentials-issued`

---

## Acceptance Criteria For This Context In Flow 03

`communications` is correctly specified when:
- it remains side-effect only
- credential messaging timing follows `franchisee-credentials-issued`
- optional observability events remain optional
