// jsdom + dompurify are ESM and are not transformed by the unit jest config.
// Only the signature sanitizer uses them, and this spec exercises wiring, not
// sanitization — so stub them at module load.
jest.mock('jsdom', () => ({
  JSDOM: class {
    window = {};
  },
}));
jest.mock('dompurify', () => ({
  __esModule: true,
  default: () => ({ sanitize: (s: string) => s }),
}));

import { Global, Module } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { Sequelize } from '@sequelize/core';
import { PostgresDialect } from '@sequelize/postgres';
import { AppModule } from '@/app.module';
import { DatabaseModule } from '@infra/database/database.module';
import { TransactionService } from '@infra/database/transaction.service';
import { EventIdempotencyRepository } from '@shared/repository/event-idempotency.repository';
import { OutboxEventRepository } from '@shared/repository/outbox-event.repository';
import { CounterRepository } from '@shared/ids/counter.repository';
import { allModels } from '@infra/database/model-pool';

/**
 * The whole Nest dependency graph must resolve.
 *
 * `nest build` only type-checks; it cannot tell you that a provider is missing
 * from a module's `providers`, that a module was deleted while something still
 * injects it, or that a `forwardRef` removal reintroduced a cycle. Those all
 * fail at boot — which, without this, means they fail in production.
 *
 * This exists to make the boundary restructuring safe: every port extraction and
 * module deletion is a DI change, and this catches all of them with no Postgres.
 *
 * The real DatabaseModule opens a connection in its factory, so it is swapped for
 * one that registers the same models against an unconnected Sequelize instance —
 * `addModels` is pure bookkeeping and never touches the network.
 */
@Global()
@Module({
  providers: [
    {
      provide: 'SEQUELIZE',
      useFactory: () => {
        const sequelize = new Sequelize({
          dialect: PostgresDialect,
          database: 'app_graph_spec',
          user: 'nobody',
          password: 'nobody',
          host: '127.0.0.1',
          port: 5432,
        });
        // Registers models + associations without connecting. A bad lazy
        // association reference throws right here.
        sequelize.addModels(allModels);
        return sequelize;
      },
    },
    TransactionService,
    EventIdempotencyRepository,
    OutboxEventRepository,
    CounterRepository,
  ],
  exports: [
    'SEQUELIZE',
    TransactionService,
    EventIdempotencyRepository,
    OutboxEventRepository,
    CounterRepository,
  ],
})
class OfflineDatabaseModule {}

describe('application dependency graph', () => {
  it('resolves every provider in AppModule', async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
      .overrideModule(DatabaseModule)
      .useModule(OfflineDatabaseModule)
      .compile();

    expect(moduleRef).toBeDefined();
    await moduleRef.close();
  }, 120_000);

  it('registers every Sequelize model exactly once', () => {
    const names = allModels.map((m) => m.name);
    expect(new Set(names).size).toBe(names.length);
  });
});
