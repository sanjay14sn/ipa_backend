import { Module } from "@nestjs/common";
import { HealthController } from "./health.controller";

/**
 * No providers: both dependencies (SEQUELIZE, SESSION_STORE) come from global
 * modules.
 */
@Module({
  controllers: [HealthController],
})
export class HealthModule {}
