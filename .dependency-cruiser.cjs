/**
 * Architecture boundaries.
 *
 * The project already states these rules twice — in docs/ddd-eda-revamp/README.md
 * ("does not import another context's ORM models") and in CLAUDE.md. The code
 * drifted from both because nothing ever checked. This file is the check; it runs
 * from test/architecture.spec.ts so it fails `npm run test:unit`, which CI runs,
 * rather than a lint step someone can skip.
 *
 * Rules land in two tiers:
 *   - `error`  — already clean (or nearly). Zero tolerance from day one.
 *   - `warn`   — the burn-down set. The architecture spec holds a COUNT BUDGET
 *                per rule; a fix is always green, a regression always fails.
 *
 * Deliberate deviation from the reference implementation (swayam): no per-module
 * `integration-events/` directory. This repo has a central
 * shared-kernel/events/domain-events.enum.ts, and shared-kernel is already a
 * leaf, so a listener importing DomainEvent creates no module edge. Splitting it
 * 18 ways would be churn with zero cycle-breaking value.
 */

/** @type {import('dependency-cruiser').IConfiguration} */
module.exports = {
  forbidden: [
    {
      name: 'no-cross-module-internals',
      comment:
        "A module may import another module's public surface (index.ts / " +
        'index-contracts.ts) only — never its domain, application, ' +
        'infrastructure or controllers. Type-only edges are exempt: Sequelize ' +
        'association wiring names sibling model types, which TypeScript erases ' +
        'and which creates no runtime coupling.',
      severity: 'warn',
      // NOTE: dependency-cruiser substitutes `$1` textually
      // (src/utl/regex-util.mjs replaceGroupPlaceholders) — it does NOT support
      // `\1` regex backreferences. A `(?!\1)` here matches nothing and the rule
      // silently reports zero, which is the failure mode the totalCruised
      // assertion in test/architecture.spec.ts exists to catch.
      from: { path: 'src/modules/([^/]+)/' },
      to: {
        path: 'src/modules/(?!$1)([^/]+)/',
        // Three public entry points, all of them leaves:
        //   index-contracts.ts     — Symbol tokens + interfaces, imports nothing
        //   *-read.module.ts       — a Nest module with `imports: []`
        //   index.ts               — the barrel (safe only for the composition root)
        pathNot:
          'src/modules/[^/]+/(index|index-contracts|[a-z-]+-read\\.module)\\.ts$',
        dependencyTypesNot: ['type-only'],
      },
    },
    {
      name: 'platform-does-not-reach-into-modules',
      comment:
        'infrastructure/ and shared-kernel/ are technical layers; business ' +
        'modules depend on them, not the reverse. model-pool.ts is the one ' +
        'sanctioned aggregation point.',
      severity: 'warn',
      from: {
        path: 'src/(infrastructure|shared-kernel)/',
        pathNot: 'src/infrastructure/database/model-pool\\.ts$',
      },
      to: {
        path: 'src/modules/',
        pathNot: 'src/modules/[^/]+/(index|index-contracts)\\.ts$',
      },
    },
    {
      name: 'no-circular',
      comment:
        'Import cycles are what forwardRef and lazy require() paper over. ' +
        'Type-only edges are excluded because TypeScript erases them: they ' +
        'produce no require() at runtime and therefore cannot cause the TDZ ' +
        'crashes this rule exists to prevent. A type-level cycle between two ' +
        'model files is harmless; a runtime one is not.',
      severity: 'warn',
      from: {},
      to: { circular: true, dependencyTypesNot: ['type-only'] },
    },

    // ── already clean: enforced hard ──────────────────────────────────────────
    {
      name: 'shared-kernel-is-leaf',
      comment: 'shared-kernel must not depend on modules or infrastructure.',
      severity: 'error',
      from: { path: 'src/shared-kernel/' },
      to: { path: 'src/(modules|infrastructure)/' },
    },
    {
      name: 'index-contracts-is-leaf',
      comment:
        'index-contracts.ts holds Symbol tokens + interfaces only. Keeping it ' +
        'importless is precisely what lets an implementation implement it ' +
        'without importing the module root — which is what removes forwardRef.',
      severity: 'error',
      from: { path: 'index-contracts\\.ts$' },
      to: { pathNot: '^src/shared-kernel/' },
    },
    {
      name: 'domain-no-framework',
      comment: 'The domain layer must not know about Nest, Sequelize or Express.',
      severity: 'error',
      from: { path: 'src/modules/[^/]+/domain/' },
      to: {
        dependencyTypes: ['npm'],
        path: '^(@nestjs|@sequelize|express|helmet|multer|pdfmake)',
      },
    },
    {
      name: 'no-orphan-modules',
      comment:
        'A file nothing imports is dead. Phase 1 removed 45 of these; this ' +
        'stops them growing back.',
      severity: 'warn',
      from: {
        orphan: true,
        pathNot: [
          '\\.d\\.ts$',
          '(^|/)(jest|eslint|dependency-cruiser)\\.config\\.(js|cjs|mjs|ts)$',
          '^src/main\\.ts$',
          // A module's public surface is allowed to have no internal importer —
          // that is what makes it a surface. Consumers migrate onto it in the
          // port phase.
          'src/modules/[^/]+/(index|index-contracts)\\.ts$',
        ],
      },
      to: {},
    },
  ],

  options: {
    doNotFollow: { path: 'node_modules' },
    // Required for `type-only` classification — without it every import looks
    // like a runtime edge and the association carve-out silently stops working.
    tsPreCompilationDeps: true,
    tsConfig: { fileName: 'tsconfig.json' },
    enhancedResolveOptions: {
      exportsFields: ['exports'],
      conditionNames: ['import', 'require', 'node', 'default', 'types'],
      mainFields: ['module', 'main', 'types', 'typings'],
    },
    cache: { folder: 'node_modules/.cache/dependency-cruiser', strategy: 'metadata' },
  },
};
