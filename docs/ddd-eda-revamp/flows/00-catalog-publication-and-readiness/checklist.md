# Flow 00 Checklist: Catalog Publication and Readiness

## Purpose

This checklist is the readiness gate for Flow 00.

Flow 00 is complete at the planning level only when:
- the full flow package exists
- the canonical context spec exists
- lifecycle, event, repository, and schema decisions are aligned

---

## Flow Summary

### Flow name
- `00-catalog-publication-and-readiness`

### Primary context
- `academic-catalog`

### Main aggregate
- `ProgramAggregate`

### Main lifecycle
- `draft -> published -> retired`

### Required events
- `academic-catalog.program-published`
- `academic-catalog.program-retired`

---

## Required Documents For This Flow

### Flow package files
- `README.md`
- `events.md`
- `repositories.md`
- `schema.md`
- `checklist.md`
- `contexts/academic-catalog.flow.md`

### Canonical context files
- `contexts/academic-catalog.context.md`

---

## Architectural Decisions That Must Be Locked

- `academic-catalog` is the sole owner of catalog writes
- `ProgramAggregate` is the mutation boundary
- publish and retire are the only required cross-context catalog events
- lifecycle is explicit in `status`
- downstream contexts do not write catalog storage
- Flow 00 starts with one aggregate-oriented public repository contract

---

## Business Logic Checklist

- [ ] a program can be created in `draft`
- [ ] only a draft program can be published
- [ ] only a published program can be retired
- [ ] publication readiness is explicit
- [ ] duplicate publish and retire requests do not emit duplicate lifecycle events
- [ ] stream, level, and transition consistency is documented

---

## Repository Contract Checklist

- [ ] `IProgramRepository.findById(id)`
- [ ] `IProgramRepository.findByCode(code)`
- [ ] `IProgramRepository.create(program)`
- [ ] `IProgramRepository.update(program)`
- [ ] no generic CRUD inflation is required
- [ ] no child-specific public repository is required up front

---

## Schema Checklist

- [ ] `programs`
- [ ] `streams`
- [ ] `levels`
- [ ] `stream_transitions`
- [ ] `outbox_events`
- [ ] explicit `status`
- [ ] publish and retire timestamps
- [ ] no duplicated availability truth is required

---

## Event Contract Checklist

- [ ] `program-published` payload is explicit
- [ ] `program-retired` payload is explicit
- [ ] both events are durable
- [ ] both events are post-commit only
- [ ] child-level events are intentionally excluded from Flow 00

---

## Future Source Files Implied By This Flow

- [ ] aggregate root and child entity files exist in the source-tree contract
- [ ] `i-program.repository.ts` exists in the source-tree contract
- [ ] publish and retire service files exist in the source-tree contract
- [ ] persistence and mapper files are explicit

---

## Tests Required Before Flow 00 Can Be Considered Complete

- [ ] publish succeeds only from `draft`
- [ ] retire succeeds only from `published`
- [ ] invalid lifecycle transitions emit no events
- [ ] repository aggregate reconstruction is defined clearly enough to test
- [ ] schema constraints support the documented lifecycle

---

## Review Gate

Flow 00 may proceed only when:
- [ ] the full package exists
- [ ] the canonical context exists
- [ ] event names match across all docs
- [ ] repository contracts match across all docs
- [ ] schema ownership matches across all docs
- [ ] new work is owned by exactly one bounded context under `src/modules/<context>`, controllers stay in `controllers/` and are split only by the auth surfaces this flow needs, cross-context behavior uses documented events or read-only ports, and no new business logic is assigned to `src/contexts`, `src/modules/commerce`, or `src/modules/operations`
