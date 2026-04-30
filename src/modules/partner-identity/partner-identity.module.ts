import { Module, forwardRef } from '@nestjs/common';
import { FranchiseeRepository } from './infrastructure/repositories/franchisee.repository';
import { FranchiseeAuthService } from './application/services/franchisee-auth.service';
import { FranchiseeService } from './application/services/franchisee.service';
import { FranchiseNetworkModule } from '../franchise-network/franchise-network.module';
import { IssueFranchiseeCredentialsListener } from './application/listeners/issue-franchisee-credentials.listener';
import { PartnerIdentityPublicController } from './controllers/public.controller';
import { PartnerIdentityFranchiseeAuthController } from './controllers/franchisee-auth.controller';

@Module({
  imports: [forwardRef(() => FranchiseNetworkModule)],
  controllers: [
    PartnerIdentityPublicController,
    PartnerIdentityFranchiseeAuthController,
  ],
  providers: [
    FranchiseeRepository,
    FranchiseeAuthService,
    FranchiseeService,
    IssueFranchiseeCredentialsListener,
  ],
  exports: [FranchiseeRepository, FranchiseeService, FranchiseeAuthService],
})
export class PartnerIdentityModule {}
