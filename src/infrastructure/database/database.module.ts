import { Global, Logger, Module } from "@nestjs/common";
import { ConfigModule, ConfigService } from "@nestjs/config";
import { createSequelizeInstance } from "./sequelize.factory";
import { TransactionService } from "./transaction.service";
import { EventIdempotencyRepository } from "../../shared-kernel/repository/event-idempotency.repository";
import { OutboxEventRepository } from "../../shared-kernel/repository/outbox-event.repository";
import { CounterRepository } from "../../shared-kernel/ids/counter.repository";
import { allModels } from "./model-pool";

@Global()
@Module({
  imports: [ConfigModule],
  providers: [
    {
      provide: "SEQUELIZE",
      inject: [ConfigService],
      useFactory: async (config: ConfigService) => {
        const log = new Logger("DatabaseModule");
        const sequelize = createSequelizeInstance(config);
        sequelize.addModels(allModels);
        try {
          await sequelize.authenticate();
          log.log("PostgreSQL connection OK");
          if (process.env.NODE_ENV !== 'production' && config.get<boolean>("database.sync")) {
            await sequelize.sync({
              alter: config.get<boolean>("database.syncAlter"),
            });
            log.log(
              `Schema sync complete (alter=${config.get<boolean>("database.syncAlter")})`,
            );
          }
        } catch (e) {
          log.error(
            "PostgreSQL connection failed — check DB is running and env (DB_HOST, DB_NAME, …)",
            e instanceof Error ? e.stack : String(e),
          );
          throw e;
        }
        return sequelize;
      },
    },
    TransactionService,
    EventIdempotencyRepository,
    OutboxEventRepository,
    CounterRepository,
  ],
  exports: [
    "SEQUELIZE",
    TransactionService,
    EventIdempotencyRepository,
    OutboxEventRepository,
    CounterRepository,
  ],
})
export class DatabaseModule {}
