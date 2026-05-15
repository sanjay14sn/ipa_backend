# Flow 00 Schema: Catalog Publication and Readiness

## Purpose

This document defines the persistence shape Flow 00 needs for catalog publication.

It restores detailed schema guidance while keeping the model lean:
- explicit lifecycle state
- one aggregate root table plus child tables
- no duplicated availability truth

---

## Scope

This schema covers:
- draft program creation
- program structure management
- program publication
- program retirement
- durable lifecycle event publication

It does not cover:
- downstream projections
- application submission
- agreements
- credentials
- payments
- activation

---

## Context Ownership

Owning context:
- `academic-catalog`

No other context may write:
- `programs`
- `streams`
- `levels`
- `stream_transitions`

---

## Schema Design Rules

- table names use `snake_case`
- business tables are pluralized
- `programs.status` is explicit lifecycle truth
- durable outbox handling is required for `program-published` and `program-retired`
- no second required field should become an independent source of truth for availability

---

## Pictorial Schema Representation

```mermaid
erDiagram
    PROGRAMS ||--o{ STREAMS : owns
    STREAMS ||--o{ LEVELS : contains
    STREAMS ||--o{ STREAM_TRANSITIONS : source
    STREAMS ||--o{ STREAM_TRANSITIONS : target
    PROGRAMS ||--o{ OUTBOX_EVENTS : emits
```

---

## Tables

## 1. `programs`

Required columns:
- `id`
- `code`
- `name`
- `description` nullable
- `program_type`
- `status` with `draft`, `published`, `retired`
- `published_at` nullable
- `retired_at` nullable
- timestamps

Required constraints:
- primary key on `id`
- unique `code`
- if `status = 'published'`, `published_at` is set
- if `status = 'retired'`, `retired_at` is set

Note:
- do not require a separate `is_selectable` column in v1
- availability can be derived from `status`

## 2. `streams`

Required columns:
- `id`
- `program_id`
- `name`
- `display_order`
- `min_age` nullable
- `max_age` nullable
- `description` nullable
- timestamps

Required constraints:
- foreign key `program_id -> programs.id`
- unique `(program_id, name)`
- unique `(program_id, display_order)`
- if both ages exist, `min_age <= max_age`

## 3. `levels`

Required columns:
- `id`
- `stream_id`
- `code`
- `name`
- `total_marks`
- `pass_mark`
- `display_order`
- `duration_in_months`
- timestamps

Required constraints:
- foreign key `stream_id -> streams.id`
- unique `(stream_id, code)`
- unique `(stream_id, display_order)`
- `total_marks > 0`
- `pass_mark >= 0`
- `pass_mark <= total_marks`
- `duration_in_months > 0`

## 4. `stream_transitions`

Required columns:
- `id`
- `from_stream_id`
- `to_stream_id`
- `to_level_display_order`
- timestamps

Required constraints:
- `from_stream_id <> to_stream_id`
- `to_level_display_order > 0`
- both linked streams belong to the same program

## 5. `outbox_events`

Required for:
- `academic-catalog.program-published`
- `academic-catalog.program-retired`

Required columns:
- `id`
- `aggregate_type`
- `aggregate_id`
- `event_name`
- `payload`
- `correlation_id`
- `occurred_at`
- `published_at` nullable
- `status`
- `created_at`

---

## Repository-To-Schema Mapping

`IProgramRepository` maps to:
- `programs`
- `streams`
- `levels`
- `stream_transitions`

Aggregate reconstruction must happen in infrastructure, not in the application layer.

---

## Event Payload Mapping

`program-published` fields map from:
- `programs.id`
- `programs.code`
- `programs.name`
- `programs.status`
- `programs.published_at`

`program-retired` fields map from:
- `programs.id`
- `programs.code`
- `programs.name`
- `programs.status`
- `programs.retired_at`

---

## Locked Decisions For Later Flows

- program availability comes from catalog lifecycle state
- later contexts depend on publish/retire events, not shared catalog writes
- catalog child structure stays inside `academic-catalog`
- Flow 00 does not lock any downstream projection table yet

---

## What This Schema Avoids On Purpose

- duplicated availability truth
- child lifecycle flags before a child lifecycle exists
- downstream tables in the catalog flow package
- generic list/search schema additions before a real read use case exists
