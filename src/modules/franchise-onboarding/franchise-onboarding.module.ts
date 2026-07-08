import { Module, forwardRef } from "@nestjs/common";
import { ContractingModule } from "../contracting/contracting.module";
import { FranchiseNetworkModule } from "../franchise-network/franchise-network.module";
import { PartnerIdentityModule } from "../partner-identity/partner-identity.module";
import { AdminRepository } from "../platform-admin/infrastructure/repositories/admin.repository";
import { FranchiseRepository } from "./infrastructure/repositories/franchise.repository";
import { FranchiseeRepository } from "./infrastructure/repositories/franchisee.repository";
import { FranchiseOnboardingService } from "./application/services/franchise-onboarding.service";
import { FranchiseReadFacade } from "./application/services/franchise-read.facade";
import { FranchiseeReadFacade } from "./application/services/franchisee-read.facade";
import { FranchiseeDashboardService } from "./application/services/franchisee-dashboard.service";
import { FranchiseeStatisticsRepository } from "./infrastructure/repositories/franchisee-statistics.repository";
import { FranchiseOnboardingPublicController } from "./controllers/public.controller";
import { FranchiseOnboardingFranchiseeAuthController } from "./controllers/franchisee-auth.controller";
import { FranchiseOnboardingAdminAuthController } from "./controllers/admin-auth.controller";

@Module({
  imports: [
    forwardRef(() => ContractingModule),
    forwardRef(() => FranchiseNetworkModule),
    forwardRef(() => PartnerIdentityModule),
  ],
  controllers: [
    FranchiseOnboardingPublicController,
    FranchiseOnboardingFranchiseeAuthController,
    FranchiseOnboardingAdminAuthController,
  ],
  providers: [
    FranchiseRepository,
    FranchiseeRepository,
    AdminRepository,
    FranchiseeStatisticsRepository,
    FranchiseOnboardingService,
    FranchiseReadFacade,
    FranchiseeReadFacade,
    FranchiseeDashboardService,
  ],
  exports: [
    FranchiseRepository,
    FranchiseeRepository,
    FranchiseReadFacade,
    FranchiseeReadFacade,
  ],
})
export class FranchiseOnboardingModule {}
