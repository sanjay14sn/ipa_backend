import { Body, Controller, Get, Post, Query, UseGuards } from "@nestjs/common";
import { FranchiseeJwtGuard } from "@infra/auth/franchisee-jwt.guard";
import { FranchiseOperationalAccessGuard } from "@infra/auth/franchise-operational-access.guard";
import { CurrentUser } from "@infra/auth/current-user.decorator";
import type { FranchiseeJwtPayload } from "@infra/auth/auth.types";
import { ListQueryDto } from "@shared/pagination/pagination.dto";
import { ApplyForFranchiseDto } from "../application/dto/apply-for-franchise.dto";
import { FranchiseNetworkService } from "../application/services/franchise-network.service";
import { FranchiseApplicationService } from "../application/services/franchise-application.service";
import { FranchiseeDashboardService } from "../application/services/franchisee-dashboard.service";

@Controller("franchise")
@UseGuards(FranchiseeJwtGuard)
export class FranchiseNetworkFranchiseeAuthController {
  constructor(
    private readonly franchise: FranchiseNetworkService,
    private readonly applications: FranchiseApplicationService,
  ) {}

  @Post("apply")
  apply(
    @CurrentUser() user: FranchiseeJwtPayload,
    @Body() dto: ApplyForFranchiseDto,
  ) {
    return this.applications.applyAuthenticated(user.sub, dto);
  }

  @Get()
  myFranchises(
    @CurrentUser() user: FranchiseeJwtPayload,
    @Query() query: ListQueryDto,
  ) {
    return this.franchise.listByFranchisee(user.sub, query);
  }
}

@Controller("franchisee")
@UseGuards(FranchiseeJwtGuard, FranchiseOperationalAccessGuard)
export class FranchiseNetworkFranchiseeDashboardController {
  constructor(private readonly dashboard: FranchiseeDashboardService) {}

  @Get("dashboard")
  franchiseeDashboard(@CurrentUser() user: FranchiseeJwtPayload) {
    return this.dashboard.getStats(user.franchiseId);
  }
}
