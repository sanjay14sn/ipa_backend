import { Global, Logger, Module } from "@nestjs/common";
import { ConfigModule, ConfigService } from "@nestjs/config";
import { createSequelizeInstance } from "./sequelize.factory";
import { TransactionService } from "./transaction.service";
import { EventIdempotencyRepository } from "../../shared-kernel/repository/event-idempotency.repository";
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
          await sequelize.sync({
            alter: true,
          });
          log.log("PostgreSQL connection OK");
          if (config.get<boolean>("database.sync")) {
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
  ],
  exports: ["SEQUELIZE", TransactionService, EventIdempotencyRepository],
})
export class DatabaseModule {}
