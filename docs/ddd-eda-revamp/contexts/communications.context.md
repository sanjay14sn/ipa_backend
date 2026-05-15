# communications Bounded Context

## 1. Purpose

`communications` owns outbound delivery work for business events that should trigger user-visible messaging.

It is the single source of truth for:
- notification dispatch records
- delivery attempt outcomes
- channel and template choices that belong to messaging itself
- communications-side idempotency

Target location:

```text
src/modules/communications/
```

This context should stay lean. It exists to isolate delivery concerns, not to become a second owner of business workflow state.

---

## 2. Responsibilities

`communications` is responsible for:
- reacting to subscribed business events
- choosing the appropriate template and channel
- creating dispatch records
- invoking delivery gateways
- recording `pending`, `sent`, or `failed` delivery state
- dispatching low-stock, backorder, replenishment, and shipment-facing notifications when those flows define a real user-visible need
- dispatching receivables reminders and hold/clearance notifications when Flow 09 events require user action

Only `communications` may:
- create and update notification dispatch records
- decide dispatch delivery state
- publish communications-owned observability events if a real consumer exists

---

## 3. Out of Scope

The following are out of scope for `communications`:
- approving applications
- creating credentials
- persisting agreements
- charging payments
- activating franchises
- becoming the owner of onboarding, billing, or franchise workflow state

`communications` reacts after business truth already exists elsewhere.

---

## 4. Ubiquitous Language

### Notification Dispatch
One unit of outbound communication work created from a business event.

### Recipient
The destination of the message, such as email or phone.

### Channel
The delivery medium, such as email or SMS.

### Template Key
The identifier of the message template.

### Source Event
The business event that caused the dispatch.

### Pending Dispatch
A dispatch that exists and is ready for delivery.

### Sent Dispatch
A dispatch whose delivery succeeded or was accepted as sent by the channel policy.

### Failed Dispatch
A dispatch whose failure was recorded by the communications context.

---

## 5. Aggregate Roots and Entities

### Aggregate Root

#### `NotificationDispatchAggregate`
This is the primary aggregate root for the context.

It owns:
- dispatch identity
- source event reference
- correlation id
- recipient
- channel
- template key
- lifecycle state
- failure information when relevant
- pending domain events when the implementation needs them

### Aggregate rules

- delivery state changes happen through the aggregate boundary
- repeated event handling must remain idempotent
- the aggregate may collect observability events, but those are optional until a real consumer exists

---

## 6. Value Objects

### `NotificationChannel`
Encapsulates allowed channel values.

### `RecipientAddress`
Encapsulates recipient identity for the chosen channel.

### `TemplateKey`
Encapsulates message template identity.

### `DispatchStatus`
Encapsulates:
- `pending`
- `sent`
- `failed`

These value objects should stay minimal. Do not create more messaging abstractions before the flow needs them.

---

## 7. Domain Events Published

Required published events in the current documented flow set:
- none

Optional observability events:
- `communications.notification-sent`
- `communications.notification-failed`

These events must not be treated as mandatory business contracts until a real subscriber or reporting workflow depends on them.

If published later, minimum payload should include:
- `eventId`
- `correlationId`
- `occurredAt`
- `notificationId`
- `sourceEventName`
- `channel`
- `recipient`
- status-specific details

---

## 8. Domain Events Subscribed

Current or near-term subscribed events:
- `franchise-onboarding.application-submitted`
- `partner-identity.franchisee-credentials-issued`
- `billing.payment-captured`
- `franchise-network.franchise-activated`
- `inventory-management.order-backordered`
- `inventory-management.stock-below-reorder-point-detected`
- `inventory-management.cycle-count-variance-detected`
- `procurement.replenishment-draft-created`
- `fulfillment.shipment-created`

Subscription rules:
- subscribers react only after business truth already exists
- missing business data should come from the source event payload or a documented read model, not by turning communications into a workflow owner

---

## 9. State Model

### Primary state owner
- `NotificationDispatchAggregate`

### States
- `pending`
- `sent`
- `failed`

### Allowed transitions
- `pending -> sent`
- `pending -> failed`

### Important rule

Dispatch outcome must never be interpreted as changing the business truth of the source context.

---

## 10. Repository Interfaces

All repository interfaces live in:

```text
src/modules/communications/domain/interfaces/
```

### `INotificationDispatchRepository`

```ts
export interface INotificationDispatchRepository {
  findByCorrelationId(
    correlationId: string,
  ): Promise<NotificationDispatchAggregate | null>;
  create(
    dispatch: NotificationDispatchAggregate,
  ): Promise<NotificationDispatchAggregate>;
  update(
    dispatch: NotificationDispatchAggregate,
  ): Promise<NotificationDispatchAggregate>;
}
```

Repository rules:
- no generic CRUD inflation
- no foreign-context write access
- no event emission from repositories

---

## 11. Application Services

All application services live in:

```text
src/modules/communications/application/services/
```

Required service set:
- `communications-listener.service.ts`
- `send-application-acknowledgement.service.ts`

Likely later services:
- `send-credentials-issued-notification.service.ts`
- `send-activation-notification.service.ts`
- `send-low-stock-alert.service.ts`
- `send-backorder-notification.service.ts`
- `send-replenishment-draft-notification.service.ts`

Service rules:
- orchestration only
- gateway calls stay out of controllers
- delivery failures must not roll back already-committed business state

---

## 12. DTOs

All DTOs live in:

```text
src/modules/communications/application/dto/
```

Required DTOs:
- `send-notification.dto.ts`
- `notification-dispatch-response.dto.ts`

This context may be fully event-driven in early flows and may not expose public HTTP DTOs immediately, but the folder structure should still stay consistent.

---

## 13. Controller Contract

Controllers live in:

```text
src/modules/communications/controllers/
```

Auth-split controller files used by the current implementation:
- `franchisee-auth.controller.ts`: franchisee notification reads and acknowledgement actions
- `admin-auth.controller.ts`: admin notification reads and counters

Not every communications flow needs a controller. If the flow is fully event-driven, keep the behavior in application services and listeners instead of adding an HTTP surface.

Controller rules:
- create only the auth surfaces the current flow actually needs
- keep communications routes inside the owning context
- controllers must stay thin and must not change onboarding, billing, or activation truth
- controllers must not query ORM models directly or hide business workflow decisions inside communications

---
## 14. Persistence Models

All persistence models live in:

```text
src/modules/communications/infrastructure/persistence/
```

Required model:
- `notification-dispatch.model.ts`

Target table:
- `notification_dispatches`

Stored fields should include:
- source event name
- correlation id
- recipient
- channel
- template key
- delivery status
- failure reason when relevant

Durable outbox handling for communications-owned events is optional until those events become real contracts.

---

## 15. Mappers

All mappers live in:

```text
src/modules/communications/infrastructure/mappers/
```

Required mapper:
- `notification-dispatch.mapper.ts`

Mapper rules:
- pure transformations only
- no gateway calls
- no event logic

---

## 16. Validators

All validators live in:

```text
src/modules/communications/domain/validators/
```

Required validator:
- `notification-dispatch.validator.ts`

Responsibilities:
- recipient presence
- valid channel/template combinations
- valid transition assumptions for `pending`, `sent`, and `failed`

---

## 17. Errors

Context errors live in:

```text
src/modules/communications/communications.errors.ts
```

Required errors:
- `NotificationDispatchNotFoundError`
- `InvalidNotificationChannelError`
- `InvalidRecipientAddressError`
- `NotificationDeliveryFailedError`

---

## 18. Required Source Tree

```text
src/modules/communications/
├── application/
│   ├── dto/
│   ├── services/
│   └── listeners/
├── controllers/
│   ├── franchisee-auth.controller.ts
│   └── admin-auth.controller.ts
├── domain/
│   ├── entities/
│   ├── value-objects/
│   ├── interfaces/
│   ├── events/
│   └── validators/
├── infrastructure/
│   ├── persistence/
│   ├── repositories/
│   ├── mappers/
│   └── gateways/
├── communications.module.ts
└── communications.errors.ts
```

Only add the controller files, listeners, services, or gateway adapters the documented flows currently need. New work must stay inside this context and must not move into `src/contexts`, `src/modules/commerce`, or `src/modules/operations`.

---

## 19. File-by-File Responsibilities

- `notification-dispatch.aggregate.ts`: dispatch lifecycle and idempotent state transitions
- `i-notification-dispatch.repository.ts`: dispatch persistence contract
- `notification-dispatch.validator.ts`: aggregate-wide validation rules
- `notification-dispatch.repository.ts`: dispatch load/save implementation
- `communications-listener.service.ts`: event intake and routing
- `send-application-acknowledgement.service.ts`: Flow 01 acknowledgement orchestration when that service is earned
- `controllers/franchisee-auth.controller.ts`: franchisee notification reads and acknowledgement actions
- `controllers/admin-auth.controller.ts`: admin notification reads and counters
- `mail.gateway.ts`: email delivery adapter
- `sms.gateway.ts`: SMS delivery adapter when used
- `communications.module.ts`: Nest wiring only

---

## 20. Related Flows

- `01-franchise-application-submission`
- `03-credentials-signing-payment-and-activation`
- `09-recurring-agreement-installments-and-compliance`
- `05-supplier-sourcing-and-purchase-order-receipts`
- `06-paid-order-demand-and-stock-allocation`
- `07-full-shipment-readiness-and-dispatch`
- `08-stock-monitoring-replenishment-and-cycle-counting`
- later approval, payment, and activation messaging flows

---

## 21. Anti-Patterns Forbidden

- making communications the owner of business workflow state
- forcing `notification-sent` or `notification-failed` to be mandatory before a real consumer exists
- querying foreign write repositories for business decisions
- letting delivery failures change submission, approval, payment, or activation truth
- adding root-level controller files or new communications behavior outside `src/modules/communications/`
