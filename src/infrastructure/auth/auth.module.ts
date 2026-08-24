import { Global, Module } from "@nestjs/common";
import { JwtModule } from "@nestjs/jwt";
import { ConfigModule, ConfigService } from "@nestjs/config";
import { FranchiseeJwtGuard } from "./franchisee-jwt.guard";
import { FranchiseOperationalAccessGuard } from "./franchise-operational-access.guard";
import { AdminJwtGuard } from "./admin-jwt.guard";
import { SuperAdminGuard } from "./super-admin.guard";
import { AdminOrFranchiseeJwtGuard } from "./admin-or-franchisee-jwt.guard";
import { CourseInstructorJwtGuard } from "./course-instructor-jwt.guard";
import { StudentJwtGuard } from "./student-jwt.guard";
import {
  InMemorySessionStore,
  RedisSessionStore,
  SESSION_STORE,
} from "./session-store";
import { PlatformAdminModule } from "../../modules/platform-admin/platform-admin.module";
import { PartnerIdentityModule } from "../../modules/partner-identity/partner-identity.module";

@Global()
@Module({
  imports: [
    PlatformAdminModule,
    PartnerIdentityModule,
    JwtModule.registerAsync({
      imports: [ConfigModule],
      inject: [ConfigService],
      useFactory: (config: ConfigService) => ({
        secret: config.get<string>("session.secret"),
        signOptions: {},
      }),
    }),
  ],
  providers: [
    {
      provide: SESSION_STORE,
      useFactory: (config: ConfigService) => {
        // An explicitly EMPTY redis.url (tests) binds the in-memory store;
        // production boot-guards against this in configuration.ts.
        const url = config.get<string>("redis.url");
        return url ? new RedisSessionStore(url) : new InMemorySessionStore();
      },
      inject: [ConfigService],
    },
    FranchiseeJwtGuard,
    FranchiseOperationalAccessGuard,
    AdminJwtGuard,
    SuperAdminGuard,
    AdminOrFranchiseeJwtGuard,
    CourseInstructorJwtGuard,
    StudentJwtGuard,
  ],
  exports: [
    JwtModule,
    SESSION_STORE,
    FranchiseeJwtGuard,
    FranchiseOperationalAccessGuard,
    AdminJwtGuard,
    SuperAdminGuard,
    AdminOrFranchiseeJwtGuard,
    CourseInstructorJwtGuard,
    StudentJwtGuard,
    PlatformAdminModule,
    PartnerIdentityModule,
  ],
})
export class AuthInfrastructureModule {}
