# Flow 01 Context Delta: communications

## Action

- `Create`

## Role Of The Context In This Flow

`communications` becomes active in Flow 01 as the owner of acknowledgement side effects.

It is responsible for:
- consuming `franchise-onboarding.application-submitted`
- creating or reusing an acknowledgement dispatch record
- attempting delivery through a gateway
- recording sent or failed dispatch state

---

## Business Logic Added By This Flow

Flow 01 adds:
- acknowledgement orchestration after submission
- communications-side deduplication for replayed submission events

It does not add:
- ownership of submission truth
- account creation
- approval logic

---

## Events Published And Subscribed In This Flow

### Subscribed
- `franchise-onboarding.application-submitted`

### Published
- none required

Optional observability events:
- `communications.notification-sent`
- `communications.notification-failed`

These remain optional until a real consumer exists.

---

## Repository Impact

Required repository interface:
- `INotificationDispatchRepository`

Required methods:
- `findByCorrelationId`
- `create`
- `update`

---

## Application-Service Impact

Required service files:
- `communications-listener.service.ts`
- `send-application-acknowledgement.service.ts`

Gateway files likely needed:
- `mail.gateway.ts`
- `sms.gateway.ts` only if SMS is in scope

---

## Persistence Impact

Required persistence file:
- `notification-dispatch.model.ts`

Required table:
- `notification_dispatches`

No required communications-owned outbox contract exists yet for Flow 01.

---

## Required Source Tree Or File Impact

```text
src/modules/communications/
├── application/
├── domain/
├── infrastructure/
├── communications.module.ts
└── communications.errors.ts
```

Plus the dispatch, listener, and gateway files listed in the canonical context spec.

---

## Out Of Scope In This Flow

- public communications controller
- mandatory observability event contracts
- retries or escalation workflows beyond basic failure recording
- mutating onboarding state

---

## Acceptance Criteria For This Context In Flow 01

`communications` is correctly specified when:
- it is clearly asynchronous
- it does not affect submission truth
- its required repository and service files are explicit
- optional observability events stay optional
