import { Controller, Get, UseGuards } from "@nestjs/common";
import { FranchiseOperationalAccessGuard } from "@infra/auth/franchise-operational-access.guard";
import { FranchiseeJwtGuard } from "@infra/auth/franchisee-jwt.guard";
import { CurrentUser } from "@infra/auth/current-user.decorator";
import type { FranchiseeJwtPayload } from "@infra/auth/auth.types";
import { FranchiseeDashboardService } from "../application/services/franchisee-dashboard.service";

@Controller("franchisee")
@UseGuards(FranchiseeJwtGuard, FranchiseOperationalAccessGuard)
export class FranchiseOnboardingFranchiseeAuthController {
  constructor(private readonly dashboard: FranchiseeDashboardService) {}

  @Get("dashboard")
  franchiseeDashboard(@CurrentUser() user: FranchiseeJwtPayload) {
    return this.dashboard.getStats(user.franchiseId);
  }
}
