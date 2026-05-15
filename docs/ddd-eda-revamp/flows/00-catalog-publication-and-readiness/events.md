# Flow 00 Events: Catalog Publication and Readiness

## Purpose

This document locks the cross-context business events introduced by Flow 00.

These are real contracts because later contexts will depend on them to decide whether a program is available for new downstream use.

---

## Required Event Inventory

Flow 00 requires exactly two cross-context business events:

1. `academic-catalog.program-published`
2. `academic-catalog.program-retired`

No additional event is required for Flow 00 implementation readiness.

---

## Event Ownership

Both events are owned and published by:
- `academic-catalog`

Future event files live in:

```text
src/modules/academic-catalog/domain/events/
├── program-published.event.ts
└── program-retired.event.ts
```

---

## Event Publication Rules

- events are published only after successful persistence
- events are durable because downstream flows depend on them
- controllers do not publish events
- repositories do not publish events
- edit-level events are intentionally out of scope for this flow

Required sequence:
1. load aggregate
2. execute transition
3. persist update
4. write outbox entry
5. publish from committed outbox

---

## Event Contract: `academic-catalog.program-published`

### Meaning
A program is now available for new downstream use.

### Trigger
- a `ProgramAggregate` transitions from `draft` to `published`

### Minimum payload
- `eventId`
- `correlationId`
- `occurredAt`
- `programId`
- `programCode`
- `programName`
- `status`
- `publishedAt`

### Optional payload
- stable summary fields a real subscriber needs

### Subscriber expectation
- treat this as the source of truth for new availability
- do not assume any other catalog event is required to decide availability

---

## Event Contract: `academic-catalog.program-retired`

### Meaning
A previously published program is no longer available for new downstream use.

### Trigger
- a `ProgramAggregate` transitions from `published` to `retired`

### Minimum payload
- `eventId`
- `correlationId`
- `occurredAt`
- `programId`
- `programCode`
- `programName`
- `status`
- `retiredAt`

### Subscriber expectation
- stop treating the program as available for new downstream use
- preserve historical references if later business records still need them

---

## Event Metadata Standards

Every event in Flow 00 must include:
- `eventId`
- `correlationId`
- `occurredAt`

If versioning is added, start with:
- `version = 1`

---

## Idempotency Rules

### Publisher rules
- repeated publish of the same unchanged program must not emit duplicate publish events
- repeated retire of the same unchanged program must not emit duplicate retire events

### Subscriber rules
- deduplicate by `eventId`
- defend against replay or delayed delivery

---

## Rejected Event Ideas For This Flow

The following are intentionally not required in Flow 00:
- `academic-catalog.program-created`
- `academic-catalog.program-updated`
- `academic-catalog.stream-created`
- `academic-catalog.level-created`

Reason:
- they add noise before a real consumer exists
- they would over-couple downstream flows to internal catalog editing behavior
