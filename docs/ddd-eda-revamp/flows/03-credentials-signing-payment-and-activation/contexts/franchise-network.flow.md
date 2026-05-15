# Flow 03 Context Delta: franchise-network

## Action

- `Create`

## Role Of The Context In This Flow

`franchise-network` becomes active in Flow 03 as the owner of the live franchise activation outcome.

It is responsible for:
- loading the approved franchise record
- activating the franchise after the prerequisites are satisfied
- publishing `franchise-network.franchise-activated`

---

## Business Logic Added By This Flow

Flow 03 adds:
- activation after prerequisite verification
- `approved -> active` lifecycle transition
- activation event publication

Target trigger in v1:
- react to `billing.payment-captured`
- verify the linked agreement is already signed before activation

---

## Events Published And Subscribed In This Flow

### Published
- `franchise-network.franchise-activated`

### Subscribed
- `billing.payment-captured`

The activation service may also use a documented read-only agreement-status port.

---

## Repository And Read-Port Impact

Required repository interface:
- `IFranchiseRepository`

Required methods:
- `findById`
- `activate`

Required read-only query port when used:
- `IAgreementStatusReadFacade`

---

## Application-Service Impact

Required service files:
- `activate-franchise.service.ts`
- `franchise-payment-listener.service.ts`

No public activation controller is required if the flow stays event-driven.

---

## Persistence Impact

Primary persistence model:
- `franchise.model.ts`

Required persisted state:
- `status = 'active'`
- `activated_at`

Required durable outbox coverage:
- `franchise-network.franchise-activated`

---

## Required Source Tree Or File Impact

Key file additions:
- `domain/interfaces/i-franchise.repository.ts`
- `domain/interfaces/i-agreement-status-read-facade.ts`
- `domain/events/franchise-activated.event.ts`
- `application/services/activate-franchise.service.ts`
- `application/services/franchise-payment-listener.service.ts`

---

## Out Of Scope In This Flow

- starter-kit assignment
- inventory
- commerce
- payment ownership
- agreement-signature ownership

---

## Acceptance Criteria For This Context In Flow 03

`franchise-network` is correctly specified when:
- activation remains owned here
- activation depends on both payment and signed-agreement verification
- no starter-kit or commerce work leaks into the activation flow
