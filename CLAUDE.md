<!-- gitnexus:start -->
# GitNexus — Code Intelligence

This project is indexed by GitNexus as **IPA-back** (10872 symbols, 28853 relationships, 300 execution flows). Use the GitNexus MCP tools to understand code, assess impact, and navigate safely.

> Index stale? Run `node .gitnexus/run.cjs analyze` from the project root — it auto-selects an available runner. No `.gitnexus/run.cjs` yet? `npx gitnexus analyze` (npm 11 crash → `npm i -g gitnexus`; #1939).

## Always Do

- **MUST run impact analysis before editing any symbol.** Before modifying a function, class, or method, run `impact({target: "symbolName", direction: "upstream"})` and report the blast radius (direct callers, affected processes, risk level) to the user.
- **MUST run `detect_changes()` before committing** to verify your changes only affect expected symbols and execution flows. For regression review, compare against the default branch: `detect_changes({scope: "compare", base_ref: "main"})`.
- **MUST warn the user** if impact analysis returns HIGH or CRITICAL risk before proceeding with edits.
- When exploring unfamiliar code, use `query({search_query: "concept"})` to find execution flows instead of grepping. It returns process-grouped results ranked by relevance.
- When you need full context on a specific symbol — callers, callees, which execution flows it participates in — use `context({name: "symbolName"})`.
- For security review, `explain({target: "fileOrSymbol"})` lists taint findings (source→sink flows; needs `analyze --pdg`).

## Never Do

- NEVER edit a function, class, or method without first running `impact` on it.
- NEVER ignore HIGH or CRITICAL risk warnings from impact analysis.
- NEVER rename symbols with find-and-replace — use `rename` which understands the call graph.
- NEVER commit changes without running `detect_changes()` to check affected scope.

## Resources

| Resource | Use for |
|----------|---------|
| `gitnexus://repo/IPA-back/context` | Codebase overview, check index freshness |
| `gitnexus://repo/IPA-back/clusters` | All functional areas |
| `gitnexus://repo/IPA-back/processes` | All execution flows |
| `gitnexus://repo/IPA-back/process/{name}` | Step-by-step execution trace |

## CLI

| Task | Read this skill file |
|------|---------------------|
| Understand architecture / "How does X work?" | `.claude/skills/gitnexus/gitnexus-exploring/SKILL.md` |
| Blast radius / "What breaks if I change X?" | `.claude/skills/gitnexus/gitnexus-impact-analysis/SKILL.md` |
| Trace bugs / "Why is X failing?" | `.claude/skills/gitnexus/gitnexus-debugging/SKILL.md` |
| Rename / extract / split / refactor | `.claude/skills/gitnexus/gitnexus-refactoring/SKILL.md` |
| Tools, resources, schema reference | `.claude/skills/gitnexus/gitnexus-guide/SKILL.md` |
| Index, status, clean, wiki CLI commands | `.claude/skills/gitnexus/gitnexus-cli/SKILL.md` |

<!-- gitnexus:end -->

---

# Behavioral Guidelines

> These bias toward caution over speed. For trivial tasks, use judgment.

## Think Before Coding

Don't assume. Don't hide confusion. Surface tradeoffs.

Before implementing:
- State your assumptions explicitly. If uncertain, ask.
- If multiple interpretations exist, present them.
- If a simpler approach exists, say so.
- If something is unclear, stop. Name what's confusing.

## Simplicity First

Minimum code that solves the problem. Nothing speculative.

- No features beyond what was asked.
- No abstractions for single-use code.
- No "flexibility" that wasn't requested.
- No error handling for impossible scenarios.
- If 200 lines could be 50, rewrite it.

## Surgical Changes

Touch only what you must. Clean up only your own mess.

- Don't "improve" adjacent code or formatting.
- Don't refactor things that aren't broken.
- Match existing style, even if you'd do it differently.
- If you notice dead code, mention it — don't delete it.

## Goal-Driven Execution

Transform tasks into verifiable goals:
- "Add validation" → "Write tests, then make them pass"
- "Fix the bug" → "Reproduce it in a test, then fix"
- "Refactor X" → "Ensure tests pass before and after"

---

# No Raw SQL in Application Code

Do **not** use raw SQL from TypeScript/JavaScript that runs as part of the app (services, repositories, controllers, guards, listeners, domain logic, or tests).

## Forbidden

- `sequelize.query`, `sequelize.queryRaw`, or any Sequelize raw query API
- String or template-literal SQL passed to the DB layer
- Driver-level raw calls (e.g. `pg` `client.query('SELECT …')`) from app code
- ORM escape hatches used to run arbitrary SQL (e.g. Prisma `$queryRaw` / `$executeRaw`, Knex `.raw()`)

```typescript
// ❌ BAD
await sequelize.query('SELECT * FROM users WHERE id = :id', { replacements: { id } });
```

## Required

Use the project's ORM/repository abstractions: models, `findAll` / `findOne` / `create` / `update` / `destroy`, scoped repositories, and typed query builders.

```typescript
// ✅ GOOD
await this.userModel.findOne({ where: { id } });
await this.userRepository.updateById(id, { bar: value });
```

## Exceptions

- Standalone `.sql` files for schema migrations or ops scripts (not imported into `src/`)
- Official migration runners that require a single SQL string in a migration file

If a use case seems to require raw SQL, stop and propose a repository/ORM-based approach instead.

---

# DDD + Event-Driven Architecture

Follow the existing layout under `src/`. A **bounded context** = one folder under `src/modules/<context-name>/`. **Cross-context business signals** go through **domain events** (`@nestjs/event-emitter`), not ad-hoc coupling in controllers.

## Module boundaries are machine-checked

`.dependency-cruiser.cjs` defines the rules; `test/architecture.spec.ts` runs them
inside `npm run test:unit`, which CI runs. This is not advisory.

- A module may import another module's **`index.ts` / `index-contracts.ts` only** —
  never its `domain/`, `application/`, `infrastructure/` or `controllers/`.
  **Type-only imports are exempt**, so a Sequelize model may name a sibling
  model's type (TypeScript erases it; no runtime coupling).
- `shared-kernel/` and `index-contracts.ts` are **leaves** — they import nothing
  from modules. Enforced at `error`; keep it that way. The leaf property of
  `index-contracts.ts` is exactly what lets an implementation implement a port
  without importing the module root, which is what removes `forwardRef`.
- `infrastructure/` and `shared-kernel/` must not reach into business modules.
  `model-pool.ts` is the one sanctioned exception.

**Four things are now hard assertions, not budgets** (`test/architecture.spec.ts`):
the Nest module graph is **acyclic**; **no file uses `forwardRef`**; read modules
import only other read modules and that subgraph is acyclic; and there are **zero
cyclic module pairs**. If you need a `forwardRef`, you have introduced a module
cycle — reach for a port instead. Adding a cross-context dependency means adding
a method to the owning context's `index-contracts.ts` and serving it from that
context's `*-read.module.ts`, not importing the module root.

A port is viable whenever the provider needs **nothing but globally-available
tokens** (repositories qualify: their ctors are `@Inject("SEQUELIZE")` plus
`@Global()` services). That test — not "is it a read?" — is what decides. Three
narrow WRITES ride on leaves for exactly this reason: `COURSE_INSTRUCTOR_SIGNATURE`,
`FRANCHISEE_SIGNATURE`, `FRANCHISEE_PROVISIONING`.

**Remaining legacy violations are budgeted, not exempted.** The spec holds a
per-rule ceiling. Fixing is always green; regressing is always red. **Lower a
budget when you fix something; never raise one to make a build pass.** Run
`npm run check:ddd-structure` to see the current violations. The surviving
`no-circular` cycles are all *within* a single module — none cross a boundary.

Traps worth knowing:
- dependency-cruiser substitutes `$1` **textually** and does not support `\1`
  backreferences. A `(?!\1)` in a rule matches nothing and reports a triumphant
  zero. That is why the spec asserts `totalCruised` before asserting any count.
- New constructor dependencies go at the **end** of the parameter list — 63 spec
  files construct services positionally.
- Parsing a `*.module.ts` for its `imports:` array: slice from `@Module(`, not
  from the first `imports:` in the file. Leaf modules document themselves with
  ``A LEAF: `imports: []` `` in the docblock, and reading the comment yields an
  almost edgeless graph that looks triumphantly acyclic. Then bracket-match —
  a regex to the next `]` runs `imports: []` into the providers array.
- `index.ts` must not re-export `index-contracts.ts`. The barrel loads the
  module root; a consumer wanting only the contract would drag it in, and that
  is a TDZ crash at import time, not a theoretical concern. Import the leaves
  directly: `@x/index-contracts` and `@x/x-read.module`.

## Layer Map

| Layer | Location | Responsibility |
|-------|----------|----------------|
| **API** | `*.controller.ts` | HTTP, auth guards, DTO validation; delegate to application services |
| **Application** | `application/services/`, `application/dto/` | Use cases, orchestration, transactions |
| **Domain** | `domain/entities/`, `domain/interfaces/`, `domain/validators/` | Entities, repository interfaces, invariants; no Sequelize imports |
| **Infrastructure** | `infrastructure/persistence/`, `repositories/`, `mappers/` | Sequelize models, repository implementations, mapping |
| **Integration events** | `events/*.emitter.ts`, `events/*.listener.ts` | Emit/subscribe to shared kernel event names |

**Shared kernel** (`src/shared-kernel/`): cross-context enums, pagination, domain event enum + payload classes, shared errors — only put types/events here if **multiple contexts** need them.

**Technical infrastructure** (`src/infrastructure/`): database, auth, mail, cache — **not** business bounded contexts.

## Event-Driven Rules

1. **Contract** — Add a string key in `shared-kernel/events/domain-events.enum.ts` (`DomainEvent`) and an immutable payload class in `shared-kernel/events/domain-events.classes.ts`.
2. **Publish** — Context-owned `*EventEmitter` injects `EventEmitter2` and calls `emit`/`emitAsync` with `DomainEvent.*` + payload.
3. **Subscribe** — Context-owned `*EventListener` uses `@OnEvent(DomainEvent.*, { async: true })` and calls that context's application service.
4. **Ownership** — The context that owns the aggregate emits when its state change is authoritative; other contexts react in listeners. Prefer **async** listeners for side effects that must not block the publisher's request.

## New Feature Checklist

1. Choose or create a context under `src/modules/<name>/`. If new, add `<name>.module.ts` and import it from `src/app.module.ts`.
2. **Domain** — `domain/entities/`, `domain/interfaces/*repository*.ts`, `domain/validators/`, context-level `*.errors.ts`.
3. **Persistence** — `infrastructure/persistence/*.model.ts`. Register new models in the context's `infrastructure/persistence/index.ts` model array — `src/infrastructure/database/model-pool.ts` aggregates the per-context arrays.
4. **Repositories** — Implement domain interfaces in `infrastructure/repositories/`; use `infrastructure/mappers/` for model ↔ entity mapping.
5. **Application** — `application/services/` for use cases; `application/dto/` for input/output types.
6. **HTTP** — Thin controllers; wire guards and call one application service per operation.
7. **Module wiring** — In `*.module.ts`: `providers`, `controllers`, `imports`, `exports`.
8. **Cross-context behavior** — Prefer events: add `DomainEvent` + class → emit → handle in listeners.

Match naming and folder shape of the closest existing context; do not introduce a parallel structure.

---

# Entity-First Domain Logic

> Applies when working on `src/modules/**/*.ts` files.

## Services Access Infra Only Through Repository Methods

Services **must not** import Sequelize model classes or call their static methods. Use domain entity types as return types, not model classes.

```typescript
// ❌ BAD — model class used as a type in a service
import { Level } from '../../infrastructure/persistence/level.model';
async createLevel(dto: CreateLevelDto): Promise<Level> { ... }

// ✅ GOOD — service depends on the domain interface / entity
import { LevelEntity } from '../../domain/entities/level.entity';
async createLevel(dto: CreateLevelDto): Promise<LevelEntity> { ... }
```

## Business Logic Lives in Entity Methods, Not Inline in Services

Services **orchestrate**. Entities **enforce invariants**.

**Correct flow:** Load via repo → Reconstitute entity → Call entity method (invariant checked here) → Persist via repo.

```typescript
// ❌ BAD — invariant written inline in the service
if (agreement.status !== AgreementStatus.PendingSignature) {
  throw new ErrorException('BAD_REQUEST', 'Cannot sign at this stage');
}

// ✅ GOOD — entity owns the state transition
const row = await this.agreementRepo.findById(id);
const entity = AgreementEntity.reconstitute(AgreementMapper.toDomain(row));
const signed = entity.sign(signaturePath, franchiseeId, paymentId, updatedBy);
await this.agreementRepo.update({ id }, AgreementMapper.toPersistence(signed.toProps()));
```

**Entity conventions:**
- `static create(input)` — new unsaved instance, enforces creation rules, sets default status.
- `static reconstitute(props)` — restore from persistence, no invariant checks.
- Domain methods (`sign`, `markPaid`, …) — enforce state machine rules and throw domain errors on violations.
- `toProps()` — expose plain data for the mapper.

## Define Aggregates for Consistency Boundaries

| Role | Has its own Repo? | Accessed how? |
|------|-------------------|---------------|
| Aggregate root | ✅ yes | Directly via `<Root>Repository` |
| Child entity | ❌ no | Loaded/saved via the root's repo |
| Other aggregate | ✅ yes | Referenced by ID only |

Cross-aggregate references use IDs only — never reach inside another aggregate's children.

---

# Persistence Repository Pattern

> Applies when working on `src/**/*.service.ts` and `src/**/*.repository.ts` files.

**All database access must live exclusively in infrastructure repository classes.** Services in `application/services/` are **forbidden** from calling Sequelize model statics directly.

## Directory Contract

| What lives where | Path |
|------------------|------|
| Base repository | `src/shared-kernel/repository/base.repository.ts` |
| Concrete repository | `src/modules/<ctx>/infrastructure/repositories/<name>.repository.ts` |
| Service (consumer) | `src/modules/<ctx>/application/services/<name>.service.ts` |

## Banned in Services

Any `Model.*` static call (`findOne`, `findAll`, `findByPk`, `findAndCountAll`, `create`, `update`, `destroy`, `bulkCreate`, `count`) must **not** appear in a service file.

## Eliminating N+1 Queries

Always eager-load via `include` in a single query; never loop and query per-row. Use bulk-keyed lookups (`Op.in`) when joining across contexts.

## Push Work to the Database

Filter, sort, aggregate, and paginate **inside the query** — never in JavaScript after loading rows. Use `fn`/`col`/`literal` for aggregations. Always specify `attributes` on includes to avoid over-fetching.

## `include` Rules

| Rule | Reason |
|------|--------|
| Always set `attributes` on each include | Avoids over-fetching |
| Set `required: false` explicitly for optional LEFT JOINs | Default can silently become INNER JOIN |
| Nest includes (max 2 levels deep) | Single SQL vs multiple round trips |
| Prefer `association: 'name'` over `model: ModelClass` | Resilient to model renames |

## Transactions

Transactions are orchestrated by the **service** via `TransactionService.run`; the **repository** receives and forwards the `transaction` option. Multi-row writes belong in the repository as named methods, not inlined in the service.
