import { Sequelize } from '@sequelize/core';
import { PostgresDialect } from '@sequelize/postgres';
import { allModels } from '@infra/database/model-pool';

/**
 * Association wiring must initialise cleanly.
 *
 * Cross-module associations are declared as
 * `@BelongsTo((s) => s.models.getOrThrow<X>('X'), ...)` so the import can be
 * `import type` — type-only edges carry no runtime coupling, which is what lets
 * two modules reference each other's models without forming an import cycle.
 *
 * The cost of that is a STRING model name, which the compiler cannot check. A
 * typo, a renamed class, or a model missing from the pool throws at
 * `addModels` — i.e. at application boot, in production. This spec moves that
 * failure to one second in CI.
 *
 * `new Sequelize(...)` does not connect; the pool is lazy until `authenticate()`.
 * `addModels` is pure bookkeeping: it registers every model first, then
 * initialises every association (sequelize-typescript.ts `addModels`), which is
 * exactly why the lazy lookup is safe regardless of file import order.
 *
 * NOTE: model definitions are registered globally against the model CLASS, so
 * `addModels` may only run once per process. Everything below shares one
 * instance — a second call throws "already registered", not an association error.
 */
describe('model pool associations', () => {
  let sequelize: Sequelize;
  let addModels: () => void;

  beforeAll(() => {
    sequelize = new Sequelize({
      dialect: PostgresDialect,
      database: 'model_pool_spec',
      user: 'nobody',
      password: 'nobody',
      host: '127.0.0.1',
      port: 5432,
    });
    addModels = () => sequelize.addModels(allModels);
  });

  it('registers every model and resolves every association', () => {
    // Throws on an unresolvable getOrThrow name, a duplicate model, or a
    // malformed association. The assertion is "does not throw".
    expect(addModels).not.toThrow();
  });

  it('has no duplicate model names', () => {
    // getOrThrow resolves by model name, which defaults to the class name
    // (model-typescript: `options.modelName ||= model.name`). Two models sharing
    // a name would make the lookup ambiguous and silently wrong.
    const names = allModels.map((m) => m.name);
    const seen = new Set<string>();
    const duplicates = names.filter((n) => seen.size === seen.add(n).size);
    expect(duplicates).toEqual([]);
  });

  it('exposes every registered model under its class name', () => {
    // Runs after the registration above; asserts the names the association
    // decorators pass to getOrThrow are actually resolvable.
    const missing = allModels
      .map((m) => m.name)
      .filter((name) => !sequelize.models.get(name));

    expect(missing).toEqual([]);
  });
});
