import { execFileSync } from 'child_process';
import { join } from 'path';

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
  'no-cross-module-internals': 309,
  // RUNTIME cycles only — type-only edges are excluded, see the rule comment.
  'no-circular': 62,
  'platform-does-not-reach-into-modules': 10,
  'no-orphan-modules': 0,
};

/**
 * Cyclic module pairs that exist today. The set matters more than the count: a
 * count alone lets you fix one cycle while introducing another. Nothing may be
 * ADDED to this list.
 */
const KNOWN_CYCLE_PAIRS = new Set([
  'academic-catalog<->bulk-import', 'academic-catalog<->ci-training',
  'academic-catalog<->contracting', 'academic-catalog<->students',
  'billing<->ci-training', 'billing<->contracting',
  'billing<->franchise-network', 'billing<->receivables',
  'bulk-import<->course-instructor', 'bulk-import<->franchise-network',
  'bulk-import<->partner-identity', 'ci-training<->contracting',
  'ci-training<->franchise-network', 'ci-training<->receivables',
  'contracting<->course-instructor', 'contracting<->franchise-network',
  'contracting<->partner-identity', 'contracting<->receivables',
  'course-instructor<->franchise-network', 'course-instructor<->partner-identity',
  'franchise-network<->partner-identity', 'franchise-network<->receivables',
  'franchise-network<->students', 'partner-identity<->students',
]);

/**
 * Closed by the type-only association conversion (2026-08-06): 18 pairs whose
 * only remaining link was Sequelize `@BelongsTo`/`@HasMany` wiring —
 * academic-catalog<->certification, <->course-instructor,
 * <->inventory-management, <->order-management; billing<->course-instructor,
 * <->order-management, <->partner-identity; ci-training<->course-instructor;
 * course-instructor<->order-management; franchise-network<->fulfillment,
 * <->inventory-management, <->order-management;
 * fulfillment<->order-management, <->partner-identity;
 * inventory-management<->order-management, <->procurement;
 * order-management<->partner-identity, <->students.
 *
 * The 24 above all have a real code edge and need the orchestration moved or
 * evented — more ports will not close them.
 */

const moduleOf = (p: string): string | null => {
  const m = /^src\/modules\/([^/]+)\//.exec(p);
  return m ? m[1] : null;
};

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

  it('introduces no new cyclic module pairs', () => {
    const found = new Set<string>();
    for (const v of summary.violations) {
      if (v.rule.name !== 'no-circular') continue;
      const a = moduleOf(v.from);
      const b = moduleOf(v.to);
      if (a && b && a !== b) found.add([a, b].sort().join('<->'));
    }
    const added = [...found].filter((p) => !KNOWN_CYCLE_PAIRS.has(p));
    expect(added).toEqual([]);
  });
});
