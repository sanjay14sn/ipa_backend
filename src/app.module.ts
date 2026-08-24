import { Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { ConfigModule } from '@nestjs/config';
import { EventEmitterModule } from '@nestjs/event-emitter';
import { ScheduleModule } from '@nestjs/schedule';
import { ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';
import configuration from './config/configuration';
import { AppLoggerModule } from './infrastructure/logging/app-logger.module';
import { DatabaseModule } from './infrastructure/database/database.module';
import { AuthInfrastructureModule } from './infrastructure/auth/auth.module';
import { MailModule } from './infrastructure/mail/mail.module';
import { RedisModule } from './infrastructure/cache/redis.module';
import { HealthModule } from './infrastructure/health/health.module';
import { SharedKernelModule } from './shared-kernel/shared-kernel.module';
import { PlatformAdminModule } from './modules/platform-admin/platform-admin.module';
import { FranchiseNetworkModule } from './modules/franchise-network/franchise-network.module';
import { ContractingModule } from './modules/contracting/contracting.module';
import { CommunicationsModule } from './modules/communications/communications.module';
import { BillingModule } from './modules/billing/billing.module';
import { CourseInstructorModule } from './modules/course-instructor/course-instructor.module';
import { CITrainingModule } from './modules/ci-training/ci-training.module';
import { InventoryManagementModule } from './modules/inventory-management/inventory-management.module';
import { ProcurementModule } from './modules/procurement/procurement.module';
import { OrderManagementModule } from './modules/order-management/order-management.module';
import { FulfillmentModule } from './modules/fulfillment/fulfillment.module';
import { ReceivablesModule } from './modules/receivables/receivables.module';
import { StudentsModule } from './modules/students/students.module';
import { CertificationModule } from './modules/certification/certification.module';
import { CompetitionsModule } from './modules/competitions/competitions.module';
import { LearningManagementModule } from './modules/learning-management/learning-management.module';

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true, load: [configuration] }),
    AppLoggerModule,
    EventEmitterModule.forRoot({ wildcard: false, global: true }),
    ScheduleModule.forRoot(),
    // Global per-IP rate limit (keys on the client IP; `trust proxy` is set in
    // main.ts so the key is the real client behind nginx, not nginx itself).
    // The public apply route carries a much tighter per-route override.
    ThrottlerModule.forRoot({
      throttlers: [{ name: 'default', ttl: 60_000, limit: 100 }],
    }),
    DatabaseModule,
    RedisModule,
    HealthModule,
    AuthInfrastructureModule,
    SharedKernelModule,
    MailModule,
    PlatformAdminModule,
    FranchiseNetworkModule,
    ContractingModule,
    CommunicationsModule,
    BillingModule,
    CourseInstructorModule,
    CITrainingModule,
    InventoryManagementModule,
    ProcurementModule,
    OrderManagementModule,
    FulfillmentModule,
    ReceivablesModule,
    StudentsModule,
    CertificationModule,
    CompetitionsModule,
    LearningManagementModule,
  ],
  providers: [{ provide: APP_GUARD, useClass: ThrottlerGuard }],
})
export class AppModule {}

