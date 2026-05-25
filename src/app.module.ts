import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { EventEmitterModule } from '@nestjs/event-emitter';
import { ScheduleModule } from '@nestjs/schedule';
import configuration from './config/configuration';
import { AppLoggerModule } from './infrastructure/logging/app-logger.module';
import { DatabaseModule } from './infrastructure/database/database.module';
import { AuthInfrastructureModule } from './infrastructure/auth/auth.module';
import { MailModule } from './infrastructure/mail/mail.module';
import { RedisModule } from './infrastructure/cache/redis.module';
import { SharedKernelModule } from './shared-kernel/shared-kernel.module';
import { PlatformAdminModule } from './modules/platform-admin/platform-admin.module';
import { FranchiseOnboardingModule } from './modules/franchise-onboarding/franchise-onboarding.module';
import { ContractingModule } from './modules/contracting/contracting.module';
import { CommunicationsModule } from './modules/communications/communications.module';
import { BillingModule } from './modules/billing/billing.module';
import { OperationsModule } from './modules/operations/operations.module';
import { CourseInstructorModule } from './modules/course-instructor/course-instructor.module';
import { CITrainingModule } from './modules/ci-training/ci-training.module';
import { InventoryManagementModule } from './modules/inventory-management/inventory-management.module';
import { ProcurementModule } from './modules/procurement/procurement.module';
import { OrderManagementModule } from './modules/order-management/order-management.module';
import { FulfillmentModule } from './modules/fulfillment/fulfillment.module';
import { ReceivablesModule } from './modules/receivables/receivables.module';
import { StudentsModule } from './modules/students/students.module';
import { CertificationModule } from './modules/certification/certification.module';
import { AdminFranchiseSetupModule } from './modules/admin-franchise-setup/admin-franchise-setup.module';
import { AdminCISetupModule } from './modules/admin-ci-setup/admin-ci-setup.module';

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true, load: [configuration] }),
    AppLoggerModule,
    EventEmitterModule.forRoot({ wildcard: false, global: true }),
    ScheduleModule.forRoot(),
    DatabaseModule,
    RedisModule,
    AuthInfrastructureModule,
    SharedKernelModule,
    MailModule,
    PlatformAdminModule,
    FranchiseOnboardingModule,
    ContractingModule,
    CommunicationsModule,
    BillingModule,
    CourseInstructorModule,
    CITrainingModule,
    OperationsModule,
    InventoryManagementModule,
    ProcurementModule,
    OrderManagementModule,
    FulfillmentModule,
    ReceivablesModule,
    StudentsModule,
    CertificationModule,
    AdminFranchiseSetupModule,
    AdminCISetupModule,
  ],
})
export class AppModule {}

