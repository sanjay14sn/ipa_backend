import { execFileSync } from 'child_process';
import { readFileSync, readdirSync } from 'fs';
import { join, relative } from 'path';

/**
 * The architecture boundary gate.
 *
 * Lives here rather than in a lint script because jest's `roots: ['<rootDir>/test']`
 * + `testRegex: '.*\\.spec\\.ts$'` pick it up automatically, so it runs inside
 * `npm run test:unit` — which CI runs. A rule that only runs in a separate,
 * skippable step is how the project's two existing written rulebooks
 * (docs/ddd-eda-revamp/, CLAUDE.md) drifted from the code in the first place.
 *
 * Ratchet design: violations are WARN in .dependency-cruiser.cjs and budgeted
 * here with `toBeLessThanOrEqual`. Fixing something is always green; regressing
 * is always red. Lower the budget in the same PR that does the work.
 *
 * Chosen over dependency-cruiser's --ignore-known baseline because that file
 * would be several thousand lines, conflict on every PR, and — the real problem
 * — would not fail when you fix a violation without regenerating it.
 */

const ROOT = join(__dirname, '..');

interface Violation {
  rule: { name: string };
  from: string;
  to: string;
}

function cruise(): { totalCruised: number; error: number; violations: Violation[] } {
  const out = execFileSync(
    'npx',
    [
      'depcruise',
      'src',
      '--config',
      '.dependency-cruiser.cjs',
      '--output-type',
      'json',
    ],
    { cwd: ROOT, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 },
  );
  return JSON.parse(out).summary;
}

/**
 * Baselined 2026-08-06. These are ceilings, not targets — every phase of the
 * structure pass lowers them. Do not raise a number to make a build green.
 */
const BUDGET: Record<string, number> = {
  // Encapsulation. Falls as consumers move onto ports. Note this is a DIFFERENT
  // measure from no-circular below: routing an import through a public surface
  // improves encapsulation without necessarily reducing coupling, so watch both.
  'no-cross-module-internals': 262,
  // RUNTIME cycles only — type-only edges are excluded, see the rule comment.
  // Every survivor is now WITHIN a single module; none cross a module boundary.
  'no-circular': 29,
  'platform-does-not-reach-into-modules': 9,
  'no-orphan-modules': 0,
};

/**
 * Ceiling on distinct cyclic module pairs.
 *
 * This is a COUNT, not a fixed set, and that is deliberate. dependency-cruiser
 * reports each elementary cycle once, attributed to whichever edge it happened
 * to discover — and there are hundreds of elementary cycles among ten module
 * files. Remove one edge and a previously-masked cycle re-canonicalises onto a
 * pair name that was never in the list, so an exact-set assertion fails on a
 * change that strictly improved the graph. That happened on the first burn-down
 * commit: `no-circular` fell 62 -> 60 while two new pair names appeared.
 *
 * `no-circular` above is the monotone signal. This count is the secondary one.
 * The snapshot below is documentation of the current shape, not an assertion.
 */
const MAX_CYCLIC_PAIRS = 0;
const moduleOf = (p: string): string | null => {
  const m = /^src\/modules\/([^/]+)\//.exec(p);
  return m ? m[1] : null;
};

/**
 * The Nest module graph, read from the `imports:` array of every `*.module.ts`.
 *
 * Deliberately separate from dependency-cruiser's file-level `no-circular`.
 * A file cycle is a code-smell; a MODULE cycle is a boot hazard — it is the
 * thing that forces `forwardRef`, and when it goes wrong Nest fails at runtime
 * with "the module at index [n] is undefined", which no type-check catches.
 * The two measures disagree often enough to be worth tracking apart: the file
 * graph still has 29 cycles, all of them inside a single module.
 */
function moduleGraph(): {
  edges: Map<string, Set<string>>;
  nameOf: Map<string, string>;
} {
  const files: string[] = [];
  const walk = (dir: string) => {
    for (const e of readdirSync(dir, { withFileTypes: true })) {
      const p = join(dir, e.name);
      if (e.isDirectory()) walk(p);
      else if (e.name.endsWith('.module.ts')) files.push(p);
    }
  };
  walk(join(ROOT, 'src'));

  const declaredIn = new Map<string, string>();
  const source = new Map<string, string>();
  for (const f of files) {
    const s = readFileSync(f, 'utf8');
    source.set(f, s);
    for (const m of s.matchAll(/export class (\w+Module)/g)) {
      declaredIn.set(m[1], f);
    }
  }

  // Two traps here, both of which produced a wrong answer while this was written:
  //  - Slice from `@Module(`, not from the first `imports:` in the file. Several
  //    leaf modules document themselves with "A LEAF: `imports: []`" in the
  //    docblock, and reading that comment reports every one of them as having no
  //    edges — i.e. a graph that looks acyclic because it is nearly empty.
  //  - Bracket-match the block; a regex to the next `]` runs `imports: []`
  //    straight into the providers array and invents edges that do not exist.
  const importsBlock = (s: string): string => {
    const decorator = s.indexOf('@Module(');
    if (decorator === -1) return '';
    const i = s.indexOf('imports:', decorator);
    if (i === -1) return '';
    const j = s.indexOf('[', i);
    let depth = 0;
    for (let k = j; k < s.length; k++) {
      if (s[k] === '[') depth++;
      else if (s[k] === ']' && --depth === 0) return s.slice(j + 1, k);
    }
    return '';
  };

  const edges = new Map<string, Set<string>>();
  for (const f of files) {
    const targets = new Set<string>();
    for (const m of importsBlock(source.get(f)!).matchAll(/(\w+Module)/g)) {
      const t = declaredIn.get(m[1]);
      if (t && t !== f) targets.add(t);
    }
    edges.set(f, targets);
  }
  const nameOf = new Map([...declaredIn].map(([n, f]) => [f, n]));
  return { edges, nameOf };
}

describe('architecture boundaries', () => {
  let summary: ReturnType<typeof cruise>;

  beforeAll(() => {
    summary = cruise();
  }, 300_000);

  /**
   * The #1 failure mode of an architecture test is a config that resolves
   * nothing and reports a triumphant zero. This actually happened while writing
   * these rules: dependency-cruiser substitutes `$1` textually and does NOT
   * support `\1` backreferences, so the cross-module rule matched nothing and
   * reported 0 violations against 400+ real ones.
   */
  it('actually cruised the codebase', () => {
    expect(summary.totalCruised).toBeGreaterThan(550);
  });

  it('has no hard-rule violations', () => {
    const errors = summary.violations.filter(
      (v) => !(v.rule.name in BUDGET),
    );
    expect(errors).toEqual([]);
    expect(summary.error).toBe(0);
  });

  it.each(Object.keys(BUDGET))('stays within budget: %s', (rule) => {
    const count = summary.violations.filter((v) => v.rule.name === rule).length;
    expect(count).toBeLessThanOrEqual(BUDGET[rule]);
  });

  it('does not grow the number of cyclic module pairs', () => {
    const found = new Set<string>();
    for (const v of summary.violations) {
      if (v.rule.name !== 'no-circular') continue;
      const a = moduleOf(v.from);
      const b = moduleOf(v.to);
      if (a && b && a !== b) found.add([a, b].sort().join('<->'));
    }
    // Failure message lists them, so a regression is diagnosable without a rerun.
    expect([...found].sort()).toEqual([]);
    expect(found.size).toBeLessThanOrEqual(MAX_CYCLIC_PAIRS);
  });
});

/**
 * Two long tails from the rating report that are too large to big-bang and too
 * easy to grow silently. Neither is a rule — they are ceilings that only ever
 * come down, so a burn-down is always green and a regression is always red.
 *
 * Deliberately NOT dependency-cruiser rules: both are about what a call looks
 * like, not about who imports whom.
 */
const TAIL_BUDGET = {
  /**
   * `.findAll()` with no limit/offset/pagination within the call. Every one is
   * a query that grows with the table — fine at 200 rows, an outage at 200k.
   */
  unboundedFindAll: 176,
  /**
   * `new ErrorException('CODE', ...)` at the call site rather than a typed
   * error class. The typed-class pattern took (52 classes now), but the inline
   * tail has not shrunk, and inline codes are what make error handling
   * untypeable and inconsistent across contexts.
   */
  inlineErrorException: 405,
};

describe('code-shape tails', () => {
  const srcFiles = (): string[] => {
    const out: string[] = [];
    const walk = (dir: string) => {
      for (const e of readdirSync(dir, { withFileTypes: true })) {
        const p = join(dir, e.name);
        if (e.isDirectory()) walk(p);
        else if (e.name.endsWith('.ts')) out.push(p);
      }
    };
    walk(join(ROOT, 'src'));
    return out;
  };

  it('does not grow unbounded findAll calls', () => {
    let count = 0;
    for (const f of srcFiles()) {
      const s = readFileSync(f, 'utf8');
      for (const m of s.matchAll(/\.findAll\(/g)) {
        const window = s.slice(m.index!, m.index! + 400);
        if (!/\blimit\b|\boffset\b|paginate/.test(window)) count++;
      }
    }
    expect(count).toBeLessThanOrEqual(TAIL_BUDGET.unboundedFindAll);
  });

  it('does not grow inline ErrorException call sites', () => {
    let count = 0;
    for (const f of srcFiles()) {
      count += (readFileSync(f, 'utf8').match(/new ErrorException\(/g) ?? [])
        .length;
    }
    expect(count).toBeLessThanOrEqual(TAIL_BUDGET.inlineErrorException);
  });
});

describe('nest module graph', () => {
  /**
   * Zero, and it stays zero.
   *
   * This is a hard assertion rather than a budget because there is no longer
   * anything to burn down — every cross-context dependency goes through a leaf
   * (`*-read.module.ts` + `index-contracts.ts`), and a leaf has `imports: []`,
   * so it cannot close a loop. A new cycle here means someone reached for a
   * module root where a port belonged.
   */
  it('is acyclic', () => {
    const { edges, nameOf } = moduleGraph();
    const cycles: string[] = [];
    const visit = (start: string, node: string, path: string[]) => {
      for (const next of edges.get(node) ?? []) {
        if (next === start && path.length >= 2) {
          cycles.push(path.map((f) => nameOf.get(f) ?? f).join(' -> '));
        } else if (!path.includes(next) && path.length < 8) {
          visit(start, next, [...path, next]);
        }
      }
    };
    for (const f of edges.keys()) visit(f, f, [f]);
    expect(cycles).toEqual([]);
  });

  /**
   * `forwardRef` is the symptom, module cycles are the disease. With the graph
   * acyclic, every one of the 86 that this codebase carried is gone. Keeping the
   * count at zero is what stops the next cycle being papered over instead of
   * fixed — if you genuinely need one, delete this test and say why.
   */
  it('needs no forwardRef', () => {
    const offenders: string[] = [];
    const walk = (dir: string) => {
      for (const e of readdirSync(dir, { withFileTypes: true })) {
        const p = join(dir, e.name);
        if (e.isDirectory()) walk(p);
        else if (e.name.endsWith('.ts')) {
          if (/\bforwardRef\s*\(/.test(readFileSync(p, 'utf8'))) {
            offenders.push(relative(ROOT, p));
          }
        }
      }
    };
    walk(join(ROOT, 'src'));
    expect(offenders).toEqual([]);
  });

  /**
   * The property the whole design rests on: a read module can be imported from
   * any direction without closing a loop, which is what lets a context read from
   * a context that reads from it.
   *
   * Stated as "read modules import only read modules" rather than the stricter
   * "imports: []" because one of them legitimately is not a leaf —
   * ReceivablesReadModule imports ContractingReadModule, since parties resolve
   * through the agreement. That is safe: a graph of read modules that only ever
   * points at other read modules still cannot reach a module root, so the two
   * assertions below (closed subgraph + acyclic) are together the real invariant.
   */
  it('keeps the read-module subgraph closed and acyclic', () => {
    const { edges, nameOf } = moduleGraph();
    const isRead = (f: string) => f.endsWith('-read.module.ts');

    const escapes: string[] = [];
    for (const [f, targets] of edges) {
      if (!isRead(f)) continue;
      for (const t of targets) {
        if (!isRead(t)) {
          escapes.push(`${nameOf.get(f) ?? f} imports ${nameOf.get(t) ?? t}`);
        }
      }
    }
    expect(escapes).toEqual([]);

    const cycles: string[] = [];
    const visit = (start: string, node: string, path: string[]) => {
      for (const next of edges.get(node) ?? []) {
        if (!isRead(next)) continue;
        if (next === start && path.length >= 2) {
          cycles.push(path.map((f) => nameOf.get(f) ?? f).join(' -> '));
        } else if (!path.includes(next) && path.length < 8) {
          visit(start, next, [...path, next]);
        }
      }
    };
    for (const f of edges.keys()) if (isRead(f)) visit(f, f, [f]);
    expect(cycles).toEqual([]);
  });
});
