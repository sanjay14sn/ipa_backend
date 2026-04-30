import { Controller, Get, UseGuards } from '@nestjs/common';
import { FranchiseOperationalAccessGuard } from '@infra/auth/franchise-operational-access.guard';
import { FranchiseeJwtGuard } from '@infra/auth/franchisee-jwt.guard';
import { CurrentUser } from '@infra/auth/current-user.decorator';
import { FranchiseeJwtPayload } from '@infra/auth/auth.types';

@Controller('franchisee')
@UseGuards(FranchiseeJwtGuard, FranchiseOperationalAccessGuard)
export class FranchiseOnboardingFranchiseeAuthController {
  @Get('dashboard')
  franchiseeDashboard(@CurrentUser() _user: FranchiseeJwtPayload) {
    return {};
  }
}
