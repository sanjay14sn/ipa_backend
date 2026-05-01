import { Global, Module, forwardRef } from '@nestjs/common';
import { JwtModule } from '@nestjs/jwt';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { FranchiseeJwtGuard } from './franchisee-jwt.guard';
import { FranchiseOperationalAccessGuard } from './franchise-operational-access.guard';
import { AdminJwtGuard } from './admin-jwt.guard';
import { SuperAdminGuard } from './super-admin.guard';
import { AdminOrFranchiseeJwtGuard } from './admin-or-franchisee-jwt.guard';
import { PlatformAdminModule } from '../../modules/platform-admin/platform-admin.module';
import { PartnerIdentityModule } from '../../modules/partner-identity/partner-identity.module';

@Global()
@Module({
  imports: [
    forwardRef(() => PlatformAdminModule),
    forwardRef(() => PartnerIdentityModule),
    JwtModule.registerAsync({
      imports: [ConfigModule],
      inject: [ConfigService],
      useFactory: (config: ConfigService) => ({
        secret: config.get<string>('jwt.franchiseeAccessSecret'),
        signOptions: {},
      }),
    }),
  ],
  providers: [
    FranchiseeJwtGuard,
    FranchiseOperationalAccessGuard,
    AdminJwtGuard,
    SuperAdminGuard,
    AdminOrFranchiseeJwtGuard,
  ],
  exports: [
    JwtModule,
    FranchiseeJwtGuard,
    FranchiseOperationalAccessGuard,
    AdminJwtGuard,
    SuperAdminGuard,
    AdminOrFranchiseeJwtGuard,
    forwardRef(() => PlatformAdminModule),
    forwardRef(() => PartnerIdentityModule),
  ],
})
export class AuthInfrastructureModule {}
