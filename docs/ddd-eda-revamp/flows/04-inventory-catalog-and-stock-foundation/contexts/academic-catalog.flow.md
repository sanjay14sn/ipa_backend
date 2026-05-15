# Flow 04 Context Delta: academic-catalog

## Action

- `Update`

## Role Of The Context In This Flow

`academic-catalog` is a read-only participant in Flow 04.

It provides:
- level summary reads
- program summary reads when needed

It does not own inventory writes.

---

## Business Logic Added Or Changed By This Flow

No new catalog lifecycle logic is added.

The only change is that the revamp explicitly documents catalog as the read-only source for inventory template targeting.

---

## Events Published And Subscribed In This Flow

### Published
- no new event required

### Subscribed
- none

---

## Repository And Read-Port Impact

Documented read-only contracts used by downstream inventory work:
- `ILevelReadFacade`
- `IProgramReadFacade`

No cross-context write repository is introduced.

---

## Application-Service Impact

Likely supporting service files:
- `get-level-summary.service.ts`
- `get-program-summary.service.ts`

These remain read-only and do not change catalog ownership.

---

## Persistence Impact

No new catalog tables are required for this flow.

Existing catalog persistence remains authoritative.

---

## Required Source Tree Or File Impact

Potential supporting additions remain inside:

```text
src/modules/academic-catalog/application/services/
```

No new controller auth surface is required beyond what the canonical context already allows.

---

## Out Of Scope In This Flow

- inventory writes
- stock balances
- inventory templates

---

## Acceptance Criteria For This Context In Flow 04

`academic-catalog` is correctly specified when:
- inventory can read level and program facts without writing catalog storage
- catalog ownership remains unchanged
